"""The little frames along the Editor's video track, made once on the server.

The browser used to make them itself: open the clip in a hidden <video>, seek to 30 points one after another and draw
each frame, which took seconds per clip. Now FFmpeg reads the clip once and lays FRAMES frames side by side in one
picture (a sprite), which is saved as WebP next to the clip and handed out from disk on every later visit.
The page cuts the sprite back into frames (frontend/src/features/editor/useFilmstrip.js).
"""
import io
import re
import subprocess
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse

from .storage import media, selected
from .runtime import jobs_dir

FRAMES = 30     # must match FRAME_COUNT in useFilmstrip.js
HEIGHT = 120    # pixels: sharp on the track on a retina screen, and the whole sprite is still tens of KB
QUALITY = 70


def _duration(ffmpeg, source):
    """The clip's length in seconds, from FFmpeg's own report (it prints it, then stops: no output was asked for)."""
    result = subprocess.run([ffmpeg, '-nostdin', '-hide_banner', '-i', str(source)], capture_output=True, text=True, timeout=30)
    found = re.search(r'Duration: (\d+):(\d+):(\d+(?:\.\d+)?)', result.stderr)
    if not found:
        raise ValueError('no duration')
    hours, minutes, seconds = found.groups()
    return int(hours)*3600 + int(minutes)*60 + float(seconds)


def _sprite(source):
    """FRAMES frames in one row, each at the middle of its slice of the clip (like filmstripTimes), as WebP."""
    from PIL import Image
    from backend.video_tools import ffmpeg
    binary = ffmpeg()
    duration = _duration(binary, source)
    if duration <= 0:
        raise ValueError('empty clip')
    result = subprocess.run([binary, '-nostdin', '-v', 'error', '-ss', f'{duration/FRAMES/2:.3f}', '-i', str(source),
                             '-vf', f'fps={FRAMES}/{duration:.3f},scale=-2:{HEIGHT},tile={FRAMES}x1',
                             '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1'],
                            capture_output=True, check=True, timeout=120)
    if not result.stdout:
        raise ValueError('no frames')
    out = io.BytesIO()
    Image.open(io.BytesIO(result.stdout)).convert('RGB').save(out, 'WEBP', quality=QUALITY, method=4)
    return out.getvalue()


def saved_path(jid, name):
    return jobs_dir()/jid/(Path(name).stem + '.filmstrip.webp')


def save(source, saved):
    """Make the sprite for `source` and keep it at `saved`. Raises when FFmpeg can't read the clip."""
    picture = _sprite(source)
    saved.parent.mkdir(parents=True, exist_ok=True)
    temporary = saved.parent/f'.{saved.name}.{uuid4().hex[:8]}'
    temporary.write_bytes(picture)
    temporary.replace(saved)   # two requests at once never hand out a half-written picture


def get_filmstrip(pid: str, jid: str, index: int, request: Request):
    """GET /api/projects/{pid}/editor/{jid}/{index}/filmstrip: the clip's frames as one WebP sprite."""
    clip = selected(pid, jid, index, request.state.user_id)
    name = Path(clip.get('clip_url', '')).name
    if clip.get('media_kind') == 'audio' or name.endswith('.mp3') or not name:
        raise HTTPException(422, 'Audio-only clips have no frames.')
    saved = saved_path(jid, name)
    local = jobs_dir()/jid/name
    stale = saved.is_file() and local.is_file() and local.stat().st_mtime_ns > saved.stat().st_mtime_ns
    if not saved.is_file() or stale:
        with media(jid, clip) as source:
            try:
                save(source, saved)
            except (OSError, ValueError, subprocess.SubprocessError):
                raise HTTPException(503, 'Could not make the clip frames. Retry.')
    return FileResponse(saved, media_type='image/webp', headers={'Cache-Control': 'private, max-age=86400'})
