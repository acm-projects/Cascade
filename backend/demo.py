"""Demo mode (the demo_final branch): the presentation-night hike demo, precomputed so it runs smoothly on stage.

When the Studio gets any footage (only the file names are sent), Cascade skips the multi-gigabyte join and
the AI search and returns, after a 2-3 second scan, 5 of the clips the finished edit uses (STUDIO_CLIPS; one prompt, no branching). "Go to Editor" joins them from a
prebuilt file, and the first AI edit asked for on that joined clip returns, in about 8 seconds, the finished edit that
Cascade's planner and renderer made. Everything after that (preview, export, YouTube) is the app's normal code.
Set CASCADE_DEMO=0 to turn it off. Assets: demo/hike/.

The finished edit (demo/hike/edited.mp4) is Cascade's own render of demo/hike/plan.json over the joined clip
(demo/hike/combined.mp4): the phone opener, the stacked count and every cut come from the renderer. To make it again
after changing the plan or the renderer:  python -m backend.demo render
"""
import json
import os
import shutil
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent/'demo'/'hike'
YOUTUBE_URL = 'https://www.youtube.com/watch?v=FsgCO9WybV0'   # the demo edit, published from Cascade
PUBLISH_SECONDS = 7.0   # Publish to YouTube on the demo edit: the link comes back after this long
STUDIO_SECONDS = 2.0   # the scan on the island runs this long (the page checks every second: the clips show at 2-3 s)
EDIT_SECONDS = 4.0   # the AI edit on the demo clip: with the page noticing it and loading the video, it shows 5-6 s after the prompt
TRENDS_SECONDS = 3.0   # Trends on the demo edit
# The clips the Studio shows, by their place in demo/hike/clips.json: the waterfall, Kashmine's peace sign, writing
# CASCADE on the rock, all of us on top of the waterfall, and Cascade on three. Go to Editor still gives the whole edit.
STUDIO_CLIPS = (0, 2, 7, 10, 12)


def enabled():
    return os.getenv('CASCADE_DEMO', '1') != '0' and (ROOT/'clips.json').is_file()


def _load(name):
    return json.loads((ROOT/name).read_text())


def source_parts():
    return _load('source_parts.json')


def names():
    return {p['name'] for p in source_parts()}


def matches(filenames):
    """Any footage given to the Studio: in demo mode every upload is the hike, whatever the files are."""
    return enabled() and len(filenames) >= 1


def is_demo_upload(owner):
    """A Studio job made from the hike recordings."""
    parts = (owner or {}).get('source_parts') or []
    return enabled() and len(parts) >= 2 and all(p.get('name') in names() for p in parts)


def stand_in():
    """The small file kept as the joined source (the real join of the recordings is ~19 GB of footage)."""
    return ROOT/'combined.mp4'   # the edit's clips joined, full quality (branches search it for real)


def stand_in_parts():
    """Where each clip sits in the stand-in source, as recordings the clip search keeps clips inside."""
    return [{'name': p['title'], 'start': p['from'], 'end': p['to']} for p in combined_parts()]


def _pace(steps, seconds, report):
    for i, message in enumerate(steps):
        report(message)
        time.sleep(seconds/len(steps))


def find_clips(job_id, folder, progress):
    """Studio: the STUDIO_CLIPS of the edit, in its order, as if found by the agent. Returns (clips, metadata)."""
    root = ROOT
    picked = json.loads((root/'clips.json').read_text())['clips']
    chosen = [i for i in STUDIO_CLIPS if i < len(picked)]
    _pace(['Reading uploaded video...', 'Transcribing the footage with Deepgram...', 'Searching the hike for the moments you asked for...',
           'Agent: checking the best moments...', 'Ranking the clips...', f'Cutting {len(chosen)} clips...'], STUDIO_SECONDS*.85, progress)
    clips = []
    where = combined_parts()   # (times inside the stand-in source, so the Editor agrees with them)
    for n, i in enumerate(chosen, start=1):
        clip = {**picked[i], 'start': where[i]['from'], 'end': where[i]['to'], 'edit_index': i}
        shutil.copyfile(root/f'clip_{i+1}.mp4', folder/f'clip_{n}.mp4')
        shutil.copyfile(root/f'clip_{i+1}.vtt', folder/f'clip_{n}.vtt')
        clips.append({**clip, 'clip_id': f'{job_id}:{n-1}', 'media_kind': 'video', 'has_video': True, 'storage': 'local',
                      'backup_state': 'local', 'encode_seconds': 0.1,
                      'clip_url': f'/clips/{job_id}/clip_{n}.mp4', 'captions_url': f'/clips/{job_id}/clip_{n}.vtt'})
    time.sleep(STUDIO_SECONDS*.15)
    return clips, {'model': 'cascade-agent', 'provider': 'openai', 'requested_clip_count': len(clips), 'backup_state': 'local'}


def is_demo_clip(owner):
    """Any clip of the demo: the joined clip from Go to Editor, or a clip straight from a demo Studio job."""
    return enabled() and bool((owner or {}).get('demo') or is_demo_upload(owner))


def is_demo_combine(refs):
    """Go to Editor with clips picked from demo Studio jobs."""
    from backend.core import jobs as job_service
    if not enabled() or not refs: return False
    for job_id in {r.job_id for r in refs}:
        try:
            if not is_demo_upload(job_service.load_json(job_service.JOBS_DIR/job_id/'owner.json')): return False
        except Exception:
            return False
    return True


def combine_parts(pid, user, refs):
    """Go to Editor in demo mode: the picked clips from the demo Studio job, read
    in one go per job (each clip's own lookups cost a database round trip apiece). None when these are not demo clips."""
    from fastapi import HTTPException
    from backend.core import jobs as job_service
    if not enabled(): return None
    jobs = {}
    for job_id in {r.job_id for r in refs}:
        folder = job_service.JOBS_DIR/job_id
        try:
            owner = job_service.load_json(folder/'owner.json')
            jobs[job_id] = (folder, job_service.load_json(folder/'results.json')['clips'])
        except Exception:
            return None
        if owner.get('user_id') != user or owner.get('project_id') != pid or not is_demo_upload(owner): return None
    info = {'has_video': True, 'has_audio': True, 'width': 1920, 'height': 1080, 'media_kind': 'video'}
    parts = []
    for r in refs:
        folder, clips = jobs[r.job_id]
        if r.clip_index >= len(clips): raise HTTPException(404, 'Clip not found.')
        clip = clips[r.clip_index]
        vtt = folder/f'clip_{r.clip_index+1}.vtt'
        parts.append({'path': folder/f'clip_{r.clip_index+1}.mp4', 'duration': float(clip['end'])-float(clip['start']), 'info': info,
                      'title': clip.get('title') or f'Clip {r.clip_index+1}', 'captions': vtt.read_text(encoding='utf-8-sig') if vtt.is_file() else '',
                      'start': float(clip['start']), 'end': float(clip['end'])})
    return parts


def combined_file():
    return ROOT/'combined.mp4'


def combined_filmstrip():
    """The timeline frames of combined.mp4, made once and kept next to it (making them takes ~8 s)."""
    saved = ROOT/'combined.filmstrip.webp'
    if not saved.is_file() or saved.stat().st_mtime < combined_file().stat().st_mtime:
        from backend.editor.filmstrip import save
        save(combined_file(), saved)
    return saved


def combined_parts():
    return _load('combined_parts.json')


def edit(out, progress):
    """AI edit: the finished edit, paced like a render. Writes out/edited.mp4 and the project; returns (plan, report)."""
    from backend.editor.ai_edit.cinema import visual
    _pace(['Getting the clip ready…', 'Transcribing what is said…', 'Watching the clip and planning the edit…',
           'Picking the shots on the beat…', 'Building the collage and transitions…', 'Adding titles and captions…',
           'Mixing the music under your voices…', 'Rendering the finished edit…'],
          EDIT_SECONDS, lambda s, k=iter(range(100)): progress(min(.95, .05+next(k)*.12), s))
    shutil.copyfile(ROOT/'edited.mp4', out/'edited.mp4')
    plan = visual.VisualPlan.model_validate_json((ROOT/'plan.json').read_text())
    return plan, _load('report.json')


def combined_info():
    """combined.mp4's probe and SHA-256, worked out once and kept next to it (the file never changes)."""
    saved = ROOT/'combined.info.json'
    if saved.is_file() and saved.stat().st_mtime >= combined_file().stat().st_mtime:
        return json.loads(saved.read_text())
    import hashlib
    from backend.media import probe_media
    digest = hashlib.sha256()
    with combined_file().open('rb') as f:
        while chunk := f.read(1024*1024): digest.update(chunk)
    info = {'probe': probe_media(combined_file()), 'sha256': digest.hexdigest()}
    saved.write_text(json.dumps(info))
    return info


def warm_up():
    """At server start in demo mode, in the background: load the edit engine's code (~1.5 s the first time) and make
    the joined video's frames and facts, so the first Go to Editor of the demo is as quick as the rest."""
    if not enabled(): return
    import threading
    def run():
        try:
            from backend.editor.ai_edit.cinema import project, visual   # noqa: F401
            from backend.editor.ai_edit import jobs   # noqa: F401
            combined_info(); combined_filmstrip()
        except Exception:
            import logging
            logging.getLogger(__name__).warning('Demo warm-up failed', exc_info=True)
    threading.Thread(target=run, daemon=True, name='cascade-demo-warm-up').start()


def trends_result(jid):
    """Trends on the demo edit: the research Cascade made on it (demo/hike/trends.json), or None."""
    from backend.core import jobs as job_service
    if not enabled() or not (ROOT/'trends.json').is_file(): return None
    try:
        if not is_demo_clip(job_service.load_json(job_service.JOBS_DIR/jid/'owner.json')): return None
        saved = _load('trends.json')
    except Exception:
        return None
    return saved if saved.get('result') else None


def start_trends(pid, jid, index, state, edit_version, root, put, running, ttl):
    """Trends on the demo edit: a research record that finishes with the saved result after TRENDS_SECONDS."""
    import threading
    import uuid
    saved = trends_result(jid)
    record = {**{k: v for k, v in saved.items() if k not in ('result', 'fresh')}, 'id': uuid.uuid4().hex, 'status': 'running',
              'message': 'Searching YouTube for hiking and camping friendship edits…', 'project_id': pid, 'job_id': jid,
              'clip_index': index, 'edit_version': edit_version, 'edit_state': state.model_dump(mode='json'), 'started_at': time.time()}
    running.add(record['id']); put(root, record)

    def finish():
        time.sleep(TRENDS_SECONDS/2)
        record['message'] = f"Comparing your edit with {len(saved['result'].get('references', []))} memorable friendship and trip edits…"
        put(root, record)
        time.sleep(TRENDS_SECONDS/2)
        record.update(status='done', result={**saved['result'], 'state': state.model_dump(mode='json')},
                      message='YouTube research ready; no edits applied.', researched_at=time.time(), expires_at=time.time()+ttl)
        put(root, record); running.discard(record['id'])
    threading.Thread(target=finish, daemon=True).start()
    return record


def is_demo_job(jid):
    """An Editor job made from the demo clips."""
    from backend.core import jobs as job_service
    if not enabled(): return False
    try:
        return is_demo_clip(job_service.load_json(job_service.JOBS_DIR/jid/'owner.json'))
    except Exception:
        return False


def youtube_upload(previous, record):
    """Publish to YouTube on the demo edit: an upload that finishes with the already published video (no network
    needed on stage). A second press keeps the first upload."""
    if previous and previous.get('demo'): return previous
    return {**record, 'status': 'Uploading', 'demo': True, 'started': time.time(), 'upload_attempted': True}


def youtube_progress(record):
    """Moves a demo upload on: Published with the video's link once PUBLISH_SECONDS have passed. True if it changed."""
    if record.get('status') != 'Uploading' or time.time()-record.get('started', 0) < PUBLISH_SECONDS: return False
    record.update(status='Published', video_id=YOUTUBE_URL.rsplit('=', 1)[-1], url=YOUTUBE_URL)
    return True


def render_edit(out=None):
    """Render demo/hike/plan.json over the joined clip with Cascade's renderer (no AI model is called). Returns its report."""
    from backend.editor.ai_edit.cinema import visual
    from backend.video_tools import ffmpeg
    plan = visual.VisualPlan.model_validate_json((ROOT/'plan.json').read_text())
    report = visual.make(ROOT/'combined.mp4', plan, Path(out or ROOT/'edited.mp4'), ffmpeg=ffmpeg(), ratio=plan.settings.ratio)
    report.pop('timeline', None)
    (ROOT/'report.json').write_text(json.dumps(report, indent=1))
    return report


if __name__ == '__main__':
    import sys
    if sys.argv[1:] == ['render']:
        print(json.dumps(render_edit(), indent=1))
    else:
        print('usage: python -m backend.demo render')
