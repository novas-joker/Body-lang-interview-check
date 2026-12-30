from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def valid_payload(low_light: bool = False, tracked_ratio: float = 0.96) -> dict:
    return {
        "interview_context": {
            "role": "Backend Software Engineer",
            "question": "Tell me about a time you debugged a production issue.",
            "duration_seconds": 115,
        },
        "reliability": {
            "face_tracked_ratio": tracked_ratio,
            "low_light_flag": low_light,
        },
        "metrics": {
            "camera_gaze_ratio": 0.68,
            "looking_down_streaks": 4,
            "smile_ratio": 0.22,
            "brow_tension_ratio": 0.31,
            "posture_slouch_seconds": 12,
            "hand_to_face_count": 3,
        },
        "timeline_events": [
            {"second": 42, "event": "prolonged_downward_gaze", "duration_sec": 6},
            {"second": 78, "event": "shoulder_slouch", "duration_sec": 12},
        ],
    }


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_rejects_extra_keys_and_raw_media():
    payload = valid_payload()
    payload["raw_video_frame"] = "data:image/jpeg;base64,..."
    res = client.post("/api/v1/report", json=payload)
    assert res.status_code == 422


def test_low_light_reliability_gate():
    payload = valid_payload(low_light=True, tracked_ratio=0.9)
    res = client.post("/api/v1/report", json=payload)
    assert res.status_code == 200
    body = res.json()
    assert body["is_reliable"] is False
    assert body["strengths"] == []
    assert body["improvements"][0]["habit"] == "Camera & Lighting Setup"


def test_low_face_tracked_ratio_gate():
    payload = valid_payload(low_light=False, tracked_ratio=0.52)
    res = client.post("/api/v1/report", json=payload)
    assert res.status_code == 200
    assert res.json()["is_reliable"] is False
