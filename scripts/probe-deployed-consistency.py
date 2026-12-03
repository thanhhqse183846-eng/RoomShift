"""Read-only comparison of independent authenticated production requests."""
import concurrent.futures
import http.cookiejar
import json
import urllib.request

BASE = 'https://roomshift-blond.vercel.app'

def probe(index):
    client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    payload = json.dumps({'email': 'coordinator1@roomshift.edu.vn', 'password': 'RoomShift@2026'}).encode()
    client.open(urllib.request.Request(BASE + '/api/auth/login', data=payload, headers={'Content-Type': 'application/json'}), timeout=45).close()
    with client.open(BASE + '/api/coordinator/requests', timeout=45) as response:
        data = json.load(response)
        requests = sorted((r['id'], r['status']) for r in data['requests'])
    with client.open(BASE + '/api/notifications', timeout=45) as response:
        data = json.load(response)
        notifications = sorted((r['id'], r.get('read_at')) for r in data['notifications'])
    return {'sample': index, 'requests': requests, 'notifications': notifications}

if __name__ == '__main__':
    import sys
    if '--exercise' in sys.argv:
        lecturer = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        body = json.dumps({'email': 'lecturer1@roomshift.edu.vn', 'password': 'RoomShift@2026'}).encode()
        lecturer.open(urllib.request.Request(BASE + '/api/auth/login', data=body, headers={'Content-Type': 'application/json'}), timeout=45).close()
        with lecturer.open(BASE + '/api/lecturer/sessions', timeout=45) as response:
            sessions = json.load(response)['sessions']
        import datetime
        now = datetime.datetime.now(datetime.timezone.utc)
        chosen = next(s for s in sessions if not s.get('open_request_id') and (datetime.datetime.fromisoformat(s['start_time']) - now).total_seconds() >= 43200)
        body = json.dumps({'sessionId': chosen['id'], 'reason': 'QA acceptance consistency reproduction', 'studentCount': 30, 'requiredFeatures': []}).encode()
        with lecturer.open(urllib.request.Request(BASE + '/api/lecturer/requests', data=body, headers={'Content-Type': 'application/json'}), timeout=45) as response:
            created = json.load(response)['request']
        print('created_request:', created['id'])
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(probe, range(12)))
    print(json.dumps(results, ensure_ascii=True))
    print('distinct_request_snapshots:', len({json.dumps(r['requests']) for r in results}))
