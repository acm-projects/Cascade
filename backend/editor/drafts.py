"""Editor drafts; extracted without changing media behavior."""
from fastapi import HTTPException, Request
from .models import Captions, Draft, Edit
from .validation import details, validate_edit, validate_media_edit
from .storage import draft_path, selected, stock_store
from .reframe import read_analysis
from .runtime import jobs_dir, load_json, save_json, metadata_exists, public_clip, read_many
from backend.services.projects_store import project_dir, require_project, project_jobs, lock

def editor_index(pid: str, request: Request, selected_only: bool = False):
    project = require_project(pid, request.state.user_id)
    jobs = list(reversed(project_jobs(pid, request.state.user_id)))
    by_id = {j['job_id']: j for j in jobs}
    # Every job's owner.json and results.json in ONE database round trip (they used to be read one at a time,
    # ~130 ms each, which kept the Editor and Export waiting several seconds)
    wanted = [jobs_dir() / j['job_id'] / name for j in jobs if j['kind'] != 'research'
              for name in ('owner.json', 'results.json')]
    records = {str(path): data for path, data in read_many(wanted).items()}
    record = lambda jid, name: records.get(str(jobs_dir() / jid / name))
    groups = {}
    for job in jobs:
        if job['kind'] == 'research':
            continue
        root = job
        visited = set()
        while root['kind'] == 'caption-styles' and root['job_id'] not in visited:
            visited.add(root['job_id'])
            owner = record(root['job_id'], 'owner.json') or {}
            parent = by_id.get(owner.get('parent_job'))
            if not parent:
                break
            root = parent
        group = groups.setdefault(root['job_id'], {**root, 'clips': []})
        results = record(job['job_id'], 'results.json')
        if results is not None:
            clips = results.get('clips', [])
            group['clips'].extend({**public_clip(c), 'job_id': job['job_id'], 'clip_index': i} for i, c in enumerate(clips))
    from backend.editor_navigation import label_waves
    sessions = [group for group in groups.values() if group['clips']]
    studio = project.get('studio', {})
    chosen = studio.get('editor_clips', [])
    allowed = {(r['job_id'], r['clip_index']) for r in chosen}
    for group in sessions:
        match = next((s for s in studio.get('sessions', []) if group['job_id'] in s['job_ids']), None)
        if match:
            group['session_name'] = match['name']
            group['session_id'] = match['id']
        if selected_only:
            group['clips'] = [{**c, **summary(pid, c, request.state.user_id, record(c['job_id'], 'owner.json'))} for c in group['clips']
                              if (c['job_id'], c['clip_index']) in allowed]
    sessions = label_waves(sessions)
    sessions = [group for group in sessions if group['clips']]
    selection = chosen[0] if selected_only and chosen else project.get('editor_selection')
    return {'sessions': sessions, 'selection': selection}


def summary(pid, clip, user, owner=None):
    """{'edited': bool, 'edited_seconds': the AI edit's length when the clip has one (what Export saves)}.
    owner: the clip job's owner.json when the caller already has it (saves a database round trip)."""
    out = {'edited': edited(pid, clip, user)}
    path = draft_path(pid, clip['job_id'], clip['clip_index'], user)
    try:
        ai = Draft.model_validate(load_json(path)).state.ai_edit if metadata_exists(path) else None
    except ValueError:
        ai = None
    if ai: out['edited_seconds'] = round(ai.duration, 2)
    from backend import demo
    if demo.enabled() and clip.get('job_id'):
        try:
            if owner is None: owner = load_json(jobs_dir()/clip['job_id']/'owner.json')
            if demo.is_demo_clip(owner): out['demo'] = True
        except Exception:
            pass
    return out


def edited(pid, clip, user):
    """Has this clip been changed in the Editor (anything beyond the untouched starting edit)? For Export's picker."""
    path = draft_path(pid, clip['job_id'], clip['clip_index'], user)
    if not metadata_exists(path):
        return False
    try:
        draft = Draft.model_validate(load_json(path))
    except ValueError:
        return False
    duration = float(clip.get('end', 0)) - float(clip.get('start', 0))
    state = draft.state.model_dump()
    untouched = Edit(start=0, end=state['end'], captions=Captions(enabled=False)).model_dump()
    return bool(draft.chat) or state != untouched or (duration > 0 and abs(state['end'] - duration) > 0.1)


def get_draft(pid: str, jid: str, index: int, request: Request):
    clip = selected(pid, jid, index, request.state.user_id)
    info = details(jid, clip)
    path = draft_path(pid, jid, index, request.state.user_id)
    draft = None
    if metadata_exists(path):
        try:
            draft = Draft.model_validate(load_json(path))
            validate_media_edit(draft.state, info)
        except (ValueError, HTTPException):
            info['warning'] += ' Outdated saved edits were reset.'
            draft = None
    if draft is None:
        # Captions are opt-in: a new clip starts with them off, and "Show captions" turns them on
        draft = Draft(state=Edit(start=0, end=info['duration'], captions=Captions(enabled=False)))
    from .storyboard import pending
    board = pending(pid, jid, index, request.state.user_id)  # still waiting for notes or "render" after a reload
    from .ai_edit.jobs import job_status, root
    job = job_status(root(pid, jid, index, request.state.user_id))  # an edit may still be running after a reload or a clip switch
    from backend import demo
    try: is_demo = demo.is_demo_clip(load_json(jobs_dir()/jid/'owner.json'))
    except Exception: is_demo = False
    return {**info, 'demo': is_demo, 'draft': draft.model_dump(), **({'storyboard': board.model_dump()} if board else {}), **({'ai_job': job} if job and job['status'] in ('queued', 'running') else {})}


def save_draft(pid: str, jid: str, index: int, body: Draft, request: Request):
    clip = selected(pid, jid, index, request.state.user_id)
    validate_media_edit(body.state, details(jid, clip))
    stock_store(pid,jid,index,request.state.user_id).verify(body.state)
    from .audio_assets import store
    store(pid,jid,index,request.state.user_id).verify(body.state)
    if body.state.reframe.enabled:read_analysis(pid,jid,index,body.state.reframe.analysis_id,request.state.user_id)
    with lock:
        path = draft_path(pid, jid, index, request.state.user_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        save_json(path, body.model_dump())
        project = require_project(pid, request.state.user_id)
        project['editor_selection'] = {'job_id': jid, 'clip_index': index}
        save_json(project_dir(request.state.user_id) / (pid + '.json'), project)
    return {'saved': True}


def save_clip(pid: str, jid: str, index: int, request: Request):
    selected(pid, jid, index, request.state.user_id)
    with lock:
        project = require_project(pid, request.state.user_id)
        entry = {'job_id': jid, 'clip_index': index}
        if entry not in project['saved_clips']:
            project['saved_clips'].append(entry)
            save_json(project_dir(request.state.user_id) / (pid + '.json'), project)
    return {'saved': True}
