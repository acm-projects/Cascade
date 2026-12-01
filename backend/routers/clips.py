"""Authenticated upload, generation progress, and clip playback routes."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from uuid import uuid4
import hashlib
import os
import re
import shutil
import threading
import time
import traceback

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse

from backend.services import projects_store
from backend.agent.website import requirements_error, select_with_agent
from backend.core import config, jobs as job_service, media as media_service, storage as storage_service
from backend.pipeline_timing import StageTimer

router = APIRouter()
MAX_STEPS = 400  # the step log shown on the website is capped


def process_upload(
    job_id,
    video_path,
    search,
    mode,
    target,
):
    folder = job_service.JOBS_DIR / job_id
    from backend.generation import options, contextual_prompt, followup_windows
    requested_count, parent_context = options(folder)
    original_search = search
    search = contextual_prompt(search, parent_context)
    started = time.monotonic()
    stage = 'starting analysis'
    steps = []
    steps_elapsed = []  # seconds since the job started, one per step (shown beside each step)
    timer = StageTimer(lambda timings, active: job_service.update_job(
        job_id, defer_persistence=True, timings=timings, timing_stage=active, timing_stage_started_at=time.time()))

    def progress(message):
        nonlocal stage
        # No time limit by default: a first run on a long video can legitimately take a while.
        # CASCADE_JOB_TIMEOUT (seconds) is an optional safety net, checked between steps.
        budget = os.getenv('CASCADE_JOB_TIMEOUT')
        if budget and time.monotonic() - started > float(budget):
            raise TimeoutError('Job processing budget exceeded')
        stage = message
        steps.append(message)
        steps_elapsed.append(round(time.monotonic() - started, 1))
        del steps[:-MAX_STEPS], steps_elapsed[:-MAX_STEPS]
        # update_job also raises JobCancelled if the user stopped the job, so cancel works mid-agent.
        job_service.update_job(job_id, defer_persistence=True, message=message, steps_log=list(steps), steps_elapsed=list(steps_elapsed))

    try:
        job_service.update_job(
            job_id,
            state="processing",
        )

        from backend import demo
        first = job_service.load_json(folder/'owner.json')
        later = first.get('source_job', job_id) != job_id
        if demo.is_demo_upload(first) and later:
            # demo mode: the first prompt already found every clip the edit uses; a second one makes nothing up
            message = 'These are all the clips for your edit. Pick them (Select all) and Go to Editor.'
            job_service.save_json(folder/'results.json', {'clips': [], 'selection_note': message, 'requested_clip_count': 0})
            job_service.update_job(job_id, state='done', message=message, clips=[], ready_clip_count=0, selection_note=message)
            return
        if demo.is_demo_upload(first):   # demo mode: every clip the finished edit uses
            clips, metadata = demo.find_clips(job_id, folder, progress)
            owner = {**first, 'duration': round(demo.combined_parts()[-1]['to'], 3), 'has_video': True, 'media_kind': 'video', 'width': 1920, 'height': 1080}
            # (the three records at once: each is a round trip to the database, so one after another took ~1 s)
            with ThreadPoolExecutor(3) as pool:
                list(pool.map(lambda item: job_service.save_json(folder/item[0], item[1]), [
                    ('owner.json', owner),
                    ('selected_clips.json', {'query': search, 'model': metadata['model'], 'provider': metadata['provider'],
                                             'clips': [{k: c[k] for k in ('start', 'end', 'title', 'explanation')} for c in clips]}),
                    ('results.json', {'clips': clips, 'timings': {}, 'steps_log': list(steps), 'steps_elapsed': list(steps_elapsed), **metadata})]))
            job_service.update_job(job_id, state='done', message=f'{len(clips)} clip(s) ready.', media_kind='video',
                                   clips=[storage_service.public_clip(c) for c in clips], ready_clip_count=len(clips), **metadata)
            from backend.services import project_thumbnails   # (the project card picture: after the clips show)
            threading.Thread(target=project_thumbnails.save, args=(job_id, clips), daemon=True).start()
            return
        progress("Reading uploaded audio..." if job_service.load_json(folder/"owner.json").get("media_kind") == "audio" else "Reading uploaded video...")
        timer.start('Video inspection')
        from backend.media import probe_media, normalize_media
        media_info = normalize_media(video_path, probe_media(video_path))
        duration = media_info['duration']
        owner = job_service.load_json(folder/'owner.json')
        owner.update(media_info)
        job_service.save_json(folder/'owner.json', owner)
        if owner.get('source_job', job_id) == job_id and not owner.get('source_s3_key'):
            from backend.services.source_backup import schedule
            schedule(folder, job_id, owner)
        suffix = '.mp4' if media_info['has_video'] else '.mp3'
        job_service.update_job(job_id, defer_persistence=True, media_kind=media_info['media_kind'])

        # The agent: Deepgram transcript, search index, and a multi-step selection of the best
        # moments across the whole video. Cutting, captions and storage below are unchanged.
        from backend.services.followup_edit import select as timestamp_edit
        direct_edit = timestamp_edit(video_path, original_search, parent_context, requested_count, duration)
        selected, transcript, metadata = direct_edit or select_with_agent(
            video_path, duration, search, target, progress, timer.start,
            **({'requested_count':requested_count} if requested_count!=4 else {}),
            **({'exclude_windows': owner['exclude_windows']} if owner.get('exclude_windows') else {}),
            **({'references': owner['parent_clips']} if len(owner.get('parent_clips', [])) > 1 else {}),
            **({'parts': owner['source_parts']} if owner.get('source_parts') else {}),
            **({'request_prompt': original_search} if parent_context else {}))
        if not direct_edit:
            selected = followup_windows(selected, parent_context, original_search, duration, target, requested_count)
        if owner.get('exclude_windows') and not direct_edit:
            before_exclusion = len(selected)
            selected = [clip for clip in selected if not any(
                min(clip['end'], end) - max(clip['start'], start) > .5 * min(clip['end'] - clip['start'], end - start)
                for start, end in owner['exclude_windows'])]
            if len(selected) < before_exclusion:
                metadata['selection_note'] = f'Found {len(selected)} new clips; others were already in this session.'
        metadata['requested_clip_count']=requested_count
        with job_service.jobs_lock:
            queued = job_service.jobs.get(job_id, {})
            if 'submission_seconds' in queued:
                metadata['submission_seconds'] = queued['submission_seconds']
                metadata['queue_wait_seconds'] = round(max(0, queued.get('started_at', time.time()) - queued['queued_at']), 3)
        if len(selected)<requested_count:
            metadata['selection_note']=f'Found {len(selected)} of {requested_count} requested suitable clips. '+metadata.get('selection_note','')

        job_service.save_json(
            folder / "selected_clips.json",
            {
                "query": search,
                "model": metadata.get('model'),
                "provider": metadata.get('provider'),
                "clips": selected,
            },
        )

        total = len(selected)
        workers = media_service.render_workers(total)
        threads = media_service.encoder_threads(workers)
        timer.start('Video rendering and storage')
        results = {}
        cloud_backup = not storage_service.uses_local_storage()
        metadata['backup_state'] = 'pending' if cloud_backup and selected else 'local'

        def encode(selection, destination):
            encoding_started = time.perf_counter()
            media_service.render_clip(video_path, selection, destination, threads)
            return round(time.perf_counter() - encoding_started, 3)

        # Launch encoders without synchronous database or cloud waits. Locally
        # playable clips are published as a stable prefix; cloud backup is a
        # separate bounded batch after the final local result manifest is saved.
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = {}
            for number, selection in enumerate(selected, start=1):
                progress(f"Cutting clip {number}/{total}...")
                filename = f"clip_{number}{suffix}"
                futures[pool.submit(encode, selection, folder / filename)] = number
            try:
                for future in as_completed(futures):
                    number = futures[future]
                    encode_seconds = future.result()
                    selection = selected[number - 1]
                    filename = f"clip_{number}{suffix}"
                    captions_filename = f"clip_{number}.vtt"
                    media_service.write_captions(folder / captions_filename, transcript, selection["start"], selection["end"])
                    progress(f"Saving clip {number}/{total}...")
                    results[number] = {
                        **selection,
                        "clip_id": f"{job_id}:{number-1}",
                        "media_kind": media_info["media_kind"],
                        "has_video": media_info["has_video"],
                        'storage': 'local',
                        'backup_state': 'pending' if cloud_backup else 'local',
                        'encode_seconds': encode_seconds,
                        "clip_url": f"/clips/{job_id}/{filename}",
                        "captions_url": f"/clips/{job_id}/{captions_filename}",
                    }
                    ready = []
                    for index in range(1, total + 1):
                        if index not in results: break
                        ready.append(storage_service.public_clip(results[index]))
                    if ready and 'first_clip_ready_seconds' not in metadata:
                        metadata['first_clip_ready_seconds'] = round(time.monotonic() - started, 3)
                    job_service.update_job(job_id, defer_persistence=True, clips=ready, ready_clip_count=len(ready), requested_clip_count=requested_count)
            except BaseException:
                for future in futures:
                    future.cancel()  # clips not started yet are skipped; running encodes finish on their own
                raise

        clips = [results[number] for number in sorted(results)]

        timings = timer.finish()
        job_service.save_json(
            folder / "results.json",
            {"clips": clips, 'timings': timings, 'steps_log': list(steps), 'steps_elapsed': list(steps_elapsed), **metadata},
        )

        job_service.update_job(
            job_id,
            state="done",

            message=(
                f"{len(clips)} clip(s) ready."
                if clips
                else "No matching clip was found."
            ),

            clips=[
                storage_service.public_clip(clip)
                for clip in clips
            ],
            **metadata,
        )

        if clips:
            from backend.services import project_thumbnails
            project_thumbnails.save(job_id, clips)   # the Projects page card picture

        if cloud_backup and clips:
            # Playback and selection are already available. Cloud failures must
            # not turn a successfully generated batch into a generation error.
            try:
                from backend.services.clip_backup import schedule
                schedule(folder, job_id)
            except Exception:
                import logging
                logging.getLogger(__name__).warning('Could not schedule clip backup for job %s; local clips retained.', job_id)

    except Exception as error:
        traceback.print_exc()
        message = job_service.processing_error(error, stage)
        projects_store.fail_feature(job_id, message)


@router.post("/upload", status_code=202)
def upload_video(
    request: Request,
    video: UploadFile = File(...),
    search: str = Form(...),
    mode: str = Form("both"),
    clip_length: int = Form(30),
    project_id: str = Form(...),
    engine: str = Form("agent"),
    clip_count: int = Form(4, ge=1, le=50),
    source_job: str | None = Form(None),
    parent_job: str | None = Form(None),
    parent_clip_index: int | None = Form(None, ge=0),
    canvas_context: str | None = Form(None),
):
    submission_started = time.monotonic()
    with projects_store.lock:
        projects_store.require_project(project_id, request.state.user_id)
        from backend.generation import MAX_CLIPS
        if not 1 <= clip_count <= MAX_CLIPS:
            raise HTTPException(400, 'Choose 1–50 clips.')
        parent_context = None
        from backend import studio
        studio_context = studio.prepare_upload(project_id,
                                               request.state.user_id, canvas_context)
        if studio_context:
            if parent_job:
                raise HTTPException(400, 'Use studio reference clips for this request.')
            source_job = studio_context['source_job']
            references = studio_context['references']
            parent_context = ({'references': references} if len(references) > 1 else references[0]) if references else None
        if parent_job:
            if parent_clip_index is None:
                raise HTTPException(400, 'Choose a parent clip.')
            parent_owner, parent = projects_store.selected_clip(project_id, projects_store.ClipInput(job_id=parent_job, clip_index=parent_clip_index), request.state.user_id)
            original = projects_store.original_source(project_id, parent_job, request.state.user_id)
            source_job = original.parent.name
            parent_context = {'clip_id': f'{parent_job}:{parent_clip_index}', 'job_id': parent_job, 'clip_index': parent_clip_index,
                              'start': parent['start'], 'end': parent['end'], 'title': parent.get('title', ''),
                              'prompt': parent_owner.get('prompt', ''), 'description': parent.get('explanation', '')}
            captions_path = job_service.JOBS_DIR / parent_job / f'clip_{parent_clip_index+1}.vtt'
            if captions_path.is_file():
                parent_context['captions'] = captions_path.read_text(encoding='utf-8-sig')[:12000]
        elif parent_clip_index is not None:
            raise HTTPException(400, 'Choose a parent generation.')
        if source_job:
            original = projects_store.original_source(project_id, source_job, request.state.user_id)
            source_job = original.parent.name
        from backend.media import validate_filename, AUDIO_EXTENSIONS
        if not source_job:
            validate_filename(video.filename)
        source_name = Path(video.filename or 'video').name
        if Path(source_name).suffix.lower() in AUDIO_EXTENSIONS:
            engine = 'agent'
        if source_job:
            source_owner = job_service.load_json(job_service.JOBS_DIR / source_job / 'owner.json')
            source_name = source_owner.get('source_name', source_name)
        storage_service.validate_clip_storage()
        # Old saved editor requests may name the retired engines; keep their source context
        # but run selection through main's configured agent, never restore Ollama or local transcription.
        if engine in ('openai','qwen'):
            engine='agent'
        if engine not in ('agent','speech','visual'):
            raise HTTPException(400, 'Invalid search engine.')
        configuration_error = requirements_error() if engine=='agent' else (
            None if os.getenv('DEEPGRAM_API_KEY','').strip() else 'DEEPGRAM_API_KEY is not set. Add it to .env and restart the server.')
        if configuration_error:
            raise HTTPException(503, configuration_error)
        search = search.strip()

        if not search or len(search) > 2000:
            raise HTTPException(
                400,
                "Enter a prompt of 1–2000 characters.",
            )

        if mode not in (
            "speech",
            "visual",
            "both",
        ):
            raise HTTPException(
                400,
                "Invalid search mode.",
            )

        if clip_length not in (5, 15, 30, 60):
            raise HTTPException(
                400,
                "Invalid clip length.",
            )

        if (
            shutil.which("ffmpeg") is None
            or shutil.which("ffprobe") is None
        ):
            raise HTTPException(
                503,
                "FFmpeg and ffprobe must be installed.",
            )

        storage_information = ({'folder': config.DEFAULT_FOLDER, 'source': 'local'} if storage_service.uses_local_storage()
                               else storage_service.resolve_storage_folder(request.state.user_id))

        job_id = uuid4().hex

        folder = job_service.JOBS_DIR / job_id
        folder.mkdir()

        video_path = folder / "source.video"

        try:
            fingerprint = hashlib.sha256()
            if source_job:
                from backend.generation import reuse_source
                fingerprint = reuse_source(original, video_path)
            else:
                with video_path.open('wb') as destination:
                    while chunk := video.file.read(1024 * 1024):
                        fingerprint.update(chunk)
                        destination.write(chunk)

            if video_path.stat().st_size == 0:
                raise HTTPException(
                    400,
                    "The uploaded file is empty.",
                )

            job_service.save_json(
                folder / "owner.json",
                {
                    "user_id": request.state.user_id,
                    "project_id": project_id,
                    "prompt": search,
                    "source_name": source_name,
                    "media_kind": "audio" if Path(source_name).suffix.lower() in AUDIO_EXTENSIONS else "video",
                    "video_sha256": fingerprint.hexdigest(),
                    "engine": engine,
                    "mode": mode if engine=="agent" else engine,
                    "clip_length": clip_length,
                    "requested_clip_count": clip_count,
                    "history_id": job_id,
                    "creation_order": 1 + max((j.get("creation_order") or i+1 for i,j in enumerate(reversed(projects_store.project_jobs(project_id, request.state.user_id))) if j["kind"] == "generation"), default=0),
                    "created_at": time.time(),
                    "source_job": source_job or job_id,
                    "parent_clip": (studio_context['references'][0] if studio_context and studio_context['references'] else parent_context),
                    "parent_clips": studio_context['references'] if studio_context else [],
                    "exclude_windows": studio_context.get('exclude_windows', []) if studio_context else [],
                    "studio_session_id": studio_context['session_id'] if studio_context else None,
                    "studio_revision_of": studio_context.get('revision_of') if studio_context else None,
                    "studio_revision_targets": studio_context.get('revision_targets', []) if studio_context else [],
                    "request_id": studio_context['request_id'] if studio_context else None,
                    # a source joined from several files: where each one sits, so clips never span two files
                    "source_parts": ((studio_context or {}).get('source_parts')
                                     or (source_owner.get('source_parts') if source_job else None)),

                    "user_folder": (
                        storage_information["folder"]
                    ),

                    "folder_source": (
                        storage_information["source"]
                    ),
                },
            )
            # Reuse only analysis from the same verified account and project.
            # Fetch this account's owner documents in one query. Loading every
            # historical owner separately added an unmeasured database round trip
            # per job before the generation worker could even start.
            for previous, owner in job_service.metadata_documents('*/owner.json', request.state.user_id, project_id):
                if previous.parent == folder:
                    continue
                if (owner.get('user_id') == request.state.user_id and owner.get('project_id') == project_id
                        and owner.get('video_sha256') == fingerprint.hexdigest()):
                    for name in ('transcript.json', 'video_descriptions.json', 'visual_analysis_settings.json', 'openai_selection.json'):
                        cached = previous.parent / name
                        if cached.is_file() and not (folder / name).exists():
                            shutil.copyfile(cached, folder / name)

        except Exception:
            shutil.rmtree(folder)
            raise

        finally:
            video.file.close()

        with job_service.jobs_lock:
            job_service.jobs[job_id] = {
                "state": "queued",
                "message": "Waiting to process...",
                "clips": [],
            }

        job_service.save_json(folder / 'progress.json', dict(job_service.jobs[job_id]))
        if studio_context:
            try:
                studio.record_submission(project_id, request.state.user_id,
                                         job_id, studio_context, search)
            except Exception:
                projects_store.fail_feature(job_id, 'Could not save the studio request. No generation was started.')
                raise
        try:
            with job_service.jobs_lock:
                job_service.jobs[job_id].update(
                    submission_seconds=round(time.monotonic() - submission_started, 3), queued_at=time.time())
            from backend.core import job_queue
            job_queue.submit('generate' if engine=='agent' else 'search',
                             job_id, video_path, search, mode if engine=='agent' else engine, clip_length)
        except Exception:
            projects_store.fail_feature(job_id, 'Could not queue generation. Retry this request.')
        return {"job_id": job_id}


@router.get("/jobs/{job_id}")
def get_job(
    job_id: str,
    request: Request,
):
    job_service.require_job_owner(
        job_id,
        request.state.user_id,
    )

    with job_service.jobs_lock:
        job = dict(job_service.jobs[job_id]) if job_id in job_service.jobs else None
    if job is not None:
        if job.get('state') == 'queued':
            job['message'] = job_service.worker.waiting_message(job_id) or job.get('message')
        return job

    results_path = (
        job_service.JOBS_DIR / job_id / "results.json"
    )

    if job_service.metadata_exists(results_path):
        results = job_service.load_json(results_path)

        clips = [
            storage_service.public_clip(clip)
            for clip in results.get("clips", [])
            if isinstance(clip, dict)
        ]

        return {
            "state": "done",

            "message": (
                "Clip 1 is ready."
                if clips
                else "No matching clip was found."
            ),

            "clips": clips,
            "steps_log": results.get("steps_log", []),
            "steps_elapsed": results.get("steps_elapsed", []),
            "timings": results.get("timings"),
            "selection_note": results.get("selection_note", ""),
        }

    raise HTTPException(
        404,
        (
            "Job unavailable. The server may have "
            "restarted before processing finished. "
            "Upload the video again."
        ),
    )


@router.get("/clips/{job_id}/{filename}")
def get_clip(
    job_id: str,
    filename: str,
    request: Request,
):
    job_service.require_job_owner(
        job_id,
        request.state.user_id,
    )

    # Keep compatibility with previously saved jobs.
    if not re.fullmatch(
        r"clip_[1-9][0-9]*\.(mp4|mp3|vtt)",
        filename,
    ):
        raise HTTPException(
            404,
            "Clip not found.",
        )

    folder = job_service.JOBS_DIR / job_id

    results_path = folder / "results.json"

    storage = None

    if job_service.metadata_exists(results_path):
        results = job_service.load_json(results_path)

        for clip in results.get("clips", []):
            field = (
                "clip_url"
                if not filename.endswith(".vtt")
                else "captions_url"
            )

            if clip.get(field) == (
                f"/clips/{job_id}/{filename}"
            ):
                storage = clip
                break

    key_field = (
        "clip_s3_key"
        if not filename.endswith(".vtt")
        else "captions_s3_key"
    )

    from backend.media import content_type
    media_type = content_type(filename)

    path = folder / filename
    if path.is_file():
        return FileResponse(
            path,
            media_type=media_type,
            headers={"Cache-Control": "no-store"},
        )

    if storage and storage.get(key_field):
        return storage_service.stream_s3(storage["s3_bucket"], storage[key_field], media_type, request.headers.get("range"))

    path = folder / filename

    if not path.is_file():
        raise HTTPException(
            404,
            "Clip not found.",
        )

    return FileResponse(
        path,
        media_type=media_type,
    )


@router.get("/api/my-clips")
def get_my_clips(request: Request):
    saved_clips = []

    owners = job_service.metadata_documents('*/owner.json', request.state.user_id)
    owners.sort(key=lambda item: item[1].get('created_at', 0), reverse=True)

    for owner_path, owner in owners:
        folder = owner_path.parent
        results_path = folder / "results.json"

        try:
            if (
                owner.get("user_id")
                != request.state.user_id or owner.get("project_deleted")
            ):
                continue

            if not job_service.metadata_exists(results_path):
                continue

            results = job_service.load_json(results_path)

            clips = results.get("clips", [])

            if not isinstance(clips, list):
                continue

            for clip in clips:
                if not isinstance(clip, dict):
                    continue

                clip_url = clip.get("clip_url")

                if not isinstance(clip_url, str):
                    continue

                match = re.fullmatch(
                    (
                        rf"/clips/{folder.name}/"
                        r"(clip_[1-9][0-9]*\.mp4)"
                    ),
                    clip_url,
                )

                if not match:
                    continue

                if (
                    not clip.get("clip_s3_key")
                    and not (
                        folder / match.group(1)
                    ).is_file()
                ):
                    continue

                saved_clips.append({
                    **storage_service.public_clip(clip),
                    "job_id": folder.name,
                })

        except (
            OSError,
            ValueError,
            TypeError,
            AttributeError,
        ):
            continue

    return JSONResponse(
        {"clips": saved_clips},
        headers={
            "Cache-Control": "no-store",
        },
    )
