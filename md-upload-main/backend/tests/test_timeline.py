"""
Test Timeline API for Agency Mode projects
Tests GET /api/agency/projects/{id}/timeline endpoint
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
SESSION_TOKEN = "test_session_agency_1775713349835"
PROJECT_ID = "proj_efd172f2996d"

@pytest.fixture
def api_client():
    """Shared requests session with auth cookie"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    session.cookies.set("session_token", SESSION_TOKEN)
    return session


class TestTimelineAPI:
    """Tests for GET /api/agency/projects/{id}/timeline endpoint"""
    
    def test_timeline_returns_200(self, api_client):
        """Timeline endpoint returns 200 for valid project"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        assert response.status_code == 200
        print("✓ Timeline endpoint returns 200")
    
    def test_timeline_returns_events_array(self, api_client):
        """Timeline response contains events array"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        assert "events" in data
        assert isinstance(data["events"], list)
        print(f"✓ Timeline returns events array with {len(data['events'])} events")
    
    def test_timeline_returns_project_data(self, api_client):
        """Timeline response contains project data"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        assert "project" in data
        assert data["project"]["project_id"] == PROJECT_ID
        print("✓ Timeline returns project data")
    
    def test_timeline_events_sorted_chronologically(self, api_client):
        """Events are sorted by timestamp in ascending order"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        timestamps = [e.get("timestamp", "") for e in events if e.get("timestamp")]
        assert timestamps == sorted(timestamps), "Events should be sorted chronologically"
        print("✓ Events are sorted chronologically")
    
    def test_timeline_includes_project_created(self, api_client):
        """Timeline includes project_created event"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        project_created = [e for e in events if e["type"] == "project_created"]
        assert len(project_created) >= 1, "Should have at least one project_created event"
        assert project_created[0]["stage"] == "brief"
        print("✓ Timeline includes project_created event")
    
    def test_timeline_includes_stage_approved(self, api_client):
        """Timeline includes stage_approved events for approved stages"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        stage_approved = [e for e in events if e["type"] == "stage_approved"]
        # Project has brief, character, storyboard approved
        assert len(stage_approved) >= 3, f"Should have at least 3 stage_approved events, got {len(stage_approved)}"
        
        approved_stages = [e["stage"] for e in stage_approved]
        assert "brief" in approved_stages
        assert "character" in approved_stages
        assert "storyboard" in approved_stages
        print(f"✓ Timeline includes {len(stage_approved)} stage_approved events")
    
    def test_timeline_includes_brief_parsed(self, api_client):
        """Timeline includes brief_parsed event"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        brief_parsed = [e for e in events if e["type"] == "brief_parsed"]
        assert len(brief_parsed) >= 1, "Should have at least one brief_parsed event"
        assert brief_parsed[0]["stage"] == "brief"
        print("✓ Timeline includes brief_parsed event")
    
    def test_timeline_includes_uploads(self, api_client):
        """Timeline includes upload events (character, production)"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        uploads = [e for e in events if e["type"] == "upload"]
        assert len(uploads) >= 2, f"Should have at least 2 upload events, got {len(uploads)}"
        
        upload_stages = [e["stage"] for e in uploads]
        assert "character" in upload_stages, "Should have character upload"
        assert "production" in upload_stages, "Should have production upload"
        print(f"✓ Timeline includes {len(uploads)} upload events")
    
    def test_timeline_includes_generations(self, api_client):
        """Timeline includes generation events (storyboard, script)"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        generations = [e for e in events if e["type"] == "generation"]
        assert len(generations) >= 4, f"Should have at least 4 generation events (2 storyboards + 2 scripts), got {len(generations)}"
        
        gen_stages = [e["stage"] for e in generations]
        assert "storyboard" in gen_stages, "Should have storyboard generation"
        assert "script" in gen_stages, "Should have script generation"
        print(f"✓ Timeline includes {len(generations)} generation events")
    
    def test_timeline_includes_reviews(self, api_client):
        """Timeline includes review events (delivery)"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        reviews = [e for e in events if e["type"] == "review"]
        assert len(reviews) >= 2, f"Should have at least 2 review events, got {len(reviews)}"
        assert all(r["stage"] == "delivery" for r in reviews), "All reviews should be in delivery stage"
        print(f"✓ Timeline includes {len(reviews)} review events")
    
    def test_timeline_actor_names_resolved(self, api_client):
        """Actor names are resolved from user collection"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        # Check that at least some events have actor_name resolved
        events_with_actor_name = [e for e in events if e.get("actor_name")]
        assert len(events_with_actor_name) > 0, "Should have events with resolved actor names"
        
        # Verify actor_name is not empty for events with actor
        for e in events:
            if e.get("actor"):
                assert e.get("actor_name"), f"Event {e['type']} should have actor_name resolved"
        print("✓ Actor names are resolved from user collection")
    
    def test_timeline_events_have_correct_stage_attribution(self, api_client):
        """Events have correct stage attribution"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        valid_stages = ["brief", "character", "storyboard", "script", "production", "delivery"]
        
        for e in events:
            assert e.get("stage") in valid_stages, f"Event {e['type']} has invalid stage: {e.get('stage')}"
        print("✓ All events have correct stage attribution")
    
    def test_timeline_events_have_required_fields(self, api_client):
        """Events have required fields: type, stage, title, timestamp"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        required_fields = ["type", "stage", "title", "timestamp"]
        
        for e in events:
            for field in required_fields:
                assert field in e, f"Event missing required field: {field}"
        print("✓ All events have required fields")
    
    def test_timeline_locked_items_have_locked_flag(self, api_client):
        """Locked items (character, storyboard, script) have locked flag"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        data = response.json()
        events = data["events"]
        
        # Check character uploads
        char_uploads = [e for e in events if e["type"] == "upload" and e["stage"] == "character"]
        locked_chars = [e for e in char_uploads if e.get("locked")]
        assert len(locked_chars) >= 1, "Should have at least one locked character"
        
        # Check storyboard generations
        sb_gens = [e for e in events if e["type"] == "generation" and e["stage"] == "storyboard"]
        locked_sbs = [e for e in sb_gens if e.get("locked")]
        assert len(locked_sbs) >= 1, "Should have at least one locked storyboard"
        
        # Check script generations
        script_gens = [e for e in events if e["type"] == "generation" and e["stage"] == "script"]
        locked_scripts = [e for e in script_gens if e.get("locked")]
        assert len(locked_scripts) >= 1, "Should have at least one locked script"
        
        print("✓ Locked items have locked flag")
    
    def test_timeline_nonexistent_project_returns_404(self, api_client):
        """Non-existent project returns 404"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/proj_nonexistent/timeline")
        assert response.status_code == 404
        print("✓ Non-existent project returns 404")
    
    def test_timeline_unauthenticated_returns_401(self):
        """Unauthenticated request returns 401"""
        session = requests.Session()
        response = session.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        assert response.status_code == 401
        print("✓ Unauthenticated request returns 401")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
