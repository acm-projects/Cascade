"""Demo mode (demo_final): any footage is the hike demo, and the database read cache stays correct."""
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import MagicMock

from backend import demo
from backend.database.metadata_store import MetadataStore


@unittest.skipUnless(demo.enabled(), 'the demo assets (demo/hike) are kept on the demo machine only')
class DemoTests(unittest.TestCase):
    def test_any_footage_is_the_hike_demo(self):
        names = sorted(demo.names())
        self.assertTrue(demo.matches(['/Users/x/' + n for n in names[:3]]))
        self.assertTrue(demo.matches(['holiday.mp4']))   # whatever the files are, the demo's clips come back
        self.assertFalse(demo.matches([]))
        self.assertTrue(demo.is_demo_upload({'source_parts': demo.source_parts()}))
        self.assertFalse(demo.is_demo_upload({'source_parts': [{'name': 'a.mp4'}, {'name': 'b.mp4'}]}))

    def test_the_studio_shows_its_five_clips_in_order(self):
        import tempfile
        from unittest.mock import patch
        picked = demo._load('clips.json')['clips']
        with tempfile.TemporaryDirectory() as folder, patch.object(demo.time, 'sleep'):
            clips, meta = demo.find_clips('j', Path(folder), lambda message: None)
            self.assertEqual([c['title'] for c in clips], [picked[i]['title'] for i in demo.STUDIO_CLIPS])
            self.assertEqual(meta['requested_clip_count'], 5)
            for n, (i, clip) in enumerate(zip(demo.STUDIO_CLIPS, clips), start=1):   # each file is that clip's own
                self.assertEqual(clip['clip_url'], f'/clips/j/clip_{n}.mp4')
                self.assertEqual((Path(folder)/f'clip_{n}.mp4').stat().st_size, (demo.ROOT/f'clip_{i+1}.mp4').stat().st_size)

    def test_the_demo_assets_are_complete(self):
        clips = demo._load('clips.json')['clips']
        self.assertEqual(len(clips), len(demo.combined_parts()))
        for n in range(1, len(clips)+1):
            self.assertTrue((demo.ROOT/f'clip_{n}.mp4').is_file() and (demo.ROOT/f'clip_{n}.vtt').is_file())
        for name in ('combined.mp4', 'edited.mp4', 'plan.json', 'report.json'):
            self.assertTrue((demo.ROOT/name).is_file(), name)


class CacheTests(unittest.TestCase):
    def store(self, rows):
        store = MetadataStore(Path('/tmp/cascade-cache-test'), 'postgres://x')
        calls = []

        @contextmanager
        def connection():
            cur = MagicMock()
            cur.execute.side_effect = lambda sql, args=(): calls.append(sql.split()[0])
            cur.fetchone.side_effect = lambda: (rows[0],)
            conn = MagicMock()
            conn.cursor.return_value.__enter__.return_value = cur
            yield conn
        store.connection = connection
        return store, calls

    def test_a_record_read_twice_costs_one_round_trip_and_a_write_is_seen_at_once(self):
        rows = [{'v': 1}]
        store, calls = self.store(rows)
        path = Path('/tmp/cascade-cache-test')/('a'*32)/'owner.json'
        self.assertEqual(store.read(path), {'v': 1})
        self.assertTrue(store.exists(path))
        self.assertEqual(calls.count('SELECT'), 1)
        store.write(path, {'v': 2}); rows[0] = {'v': 2}
        self.assertEqual(store.read(path), {'v': 2})
        got = store.read(path); got['v'] = 99   # callers may change what they read
        self.assertEqual(store.read(path), {'v': 2})


if __name__ == '__main__':
    unittest.main()
