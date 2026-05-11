"""
Agency Mode API Tests
Tests for the Agency Mode feature including:
- Agency CRUD (create, get)
- Projects CRUD (create, list, get)
- Brief intake with AI parsing
- Character versioning
- Stage approval gates
- Comments
- Member invites (clients/vendors)
"""

import pytest
import requests
import os
import uuid
import time

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
AUTH_TOKEN = "test_agency_session_123"
TEST_PROJECT_ID = "proj_7224587e2482"
TEST_AGENCY_ID = "agency_004c6c048844"


@pytest.fixture
def api_client():
    """Shared requests session with auth header"""
    session = requests.Session()
    session.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {AUTH_TOKEN}"
    })
    return session


class TestAgencyAuth:
    """Test authentication for agency endpoints"""
    
    def test_agency_me_without_auth(self):
        """GET /api/agency/me without auth should return 401"""
        response = requests.get(f"{BASE_URL}/api/agency/me")
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ GET /api/agency/me without auth returns 401")
    
    def test_agency_me_with_auth(self, api_client):
        """GET /api/agency/me with valid auth returns agency info"""
        response = api_client.get(f"{BASE_URL}/api/agency/me")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        assert "agency" in data
        assert "role" in data
        assert "user" in data
        assert data["agency"]["agency_id"] == TEST_AGENCY_ID
        assert data["role"] == "admin"
        print(f"✓ GET /api/agency/me returns agency: {data['agency']['name']}")


class TestAgencyDashboard:
    """Test agency dashboard endpoint"""
    
    def test_dashboard_returns_stats(self, api_client):
        """GET /api/agency/dashboard returns stats and recent projects"""
        response = api_client.get(f"{BASE_URL}/api/agency/dashboard")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        # Verify structure
        assert "agency" in data
        assert "stats" in data
        assert "recent_projects" in data
        
        # Verify stats fields
        stats = data["stats"]
        assert "total_projects" in stats
        assert "active_projects" in stats
        assert "completed_projects" in stats
        assert "total_members" in stats
        assert "clients" in stats
        assert "vendors" in stats
        assert "stage_counts" in stats
        
        # Verify stage_counts has all 6 stages
        stage_counts = stats["stage_counts"]
        expected_stages = ["brief", "character", "storyboard", "script", "production", "delivery"]
        for stage in expected_stages:
            assert stage in stage_counts, f"Missing stage: {stage}"
        
        print(f"✓ GET /api/agency/dashboard returns stats: {stats['total_projects']} projects")


class TestAgencyProjects:
    """Test project CRUD operations"""
    
    def test_list_projects(self, api_client):
        """GET /api/agency/projects returns list of projects"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        assert isinstance(data, list)
        assert len(data) >= 1, "Expected at least 1 project"
        
        # Verify project structure
        project = data[0]
        assert "project_id" in project
        assert "name" in project
        assert "current_stage" in project
        assert "stages" in project
        print(f"✓ GET /api/agency/projects returns {len(data)} projects")
    
    def test_get_project_detail(self, api_client):
        """GET /api/agency/projects/{id} returns project with stages"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert data["project_id"] == TEST_PROJECT_ID
        assert "stages" in data
        
        # Verify all 6 stages exist
        stages = data["stages"]
        expected_stages = ["brief", "character", "storyboard", "script", "production", "delivery"]
        for stage in expected_stages:
            assert stage in stages, f"Missing stage: {stage}"
            assert "status" in stages[stage]
            assert "approved" in stages[stage]
        
        # Brief should be active, others locked initially
        assert stages["brief"]["status"] in ["active", "completed", "changes_requested"]
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID} returns project with 6 stages")
    
    def test_get_nonexistent_project(self, api_client):
        """GET /api/agency/projects/{invalid_id} returns 404"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/nonexistent_project")
        assert response.status_code == 404, f"Expected 404, got {response.status_code}"
        print("✓ GET /api/agency/projects/nonexistent returns 404")
    
    def test_create_project(self, api_client):
        """POST /api/agency/projects creates project with 6 stages"""
        unique_name = f"TEST_Project_{uuid.uuid4().hex[:8]}"
        payload = {
            "name": unique_name,
            "description": "Test project for API testing",
            "client_name": "Test Client"
        }
        response = api_client.post(f"{BASE_URL}/api/agency/projects", json=payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "project_id" in data
        assert data["name"] == unique_name
        assert data["current_stage"] == "brief"
        
        # Verify stages - brief=active, rest=locked
        stages = data["stages"]
        assert stages["brief"]["status"] == "active"
        for stage in ["character", "storyboard", "script", "production", "delivery"]:
            assert stages[stage]["status"] == "locked", f"Stage {stage} should be locked"
        
        print(f"✓ POST /api/agency/projects creates project: {data['project_id']}")
        return data["project_id"]


class TestBriefIntake:
    """Test brief submission and AI parsing"""
    
    def test_get_brief(self, api_client):
        """GET /api/agency/projects/{id}/brief returns brief data"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/brief")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        # Brief should exist for test project
        assert "brief_id" in data or "brief" in data
        if "brief_id" in data:
            assert "raw_text" in data
            assert "parsed_data" in data
            print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/brief returns brief with parsed_data")
        else:
            print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/brief returns {data}")
    
    def test_submit_brief_with_ai_parsing(self, api_client):
        """POST /api/agency/projects/{id}/brief submits brief and AI parses it"""
        # First create a new project for this test
        unique_name = f"TEST_BriefProject_{uuid.uuid4().hex[:8]}"
        create_resp = api_client.post(f"{BASE_URL}/api/agency/projects", json={
            "name": unique_name,
            "description": "Project for brief testing"
        })
        assert create_resp.status_code == 200
        new_project_id = create_resp.json()["project_id"]
        
        # Submit brief
        brief_text = """
        Create a video ad for a skincare brand targeting women aged 25-35.
        The character should be a confident, professional woman with clear skin.
        Platform: TikTok. Tone: aspirational but relatable.
        Key message: Healthy skin starts with the right routine.
        Visual style: Clean, minimal, bright lighting.
        """
        
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{new_project_id}/brief",
            json={"raw_text": brief_text}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "brief_id" in data
        assert "raw_text" in data
        assert "parsed_data" in data
        
        # Verify AI parsed fields
        parsed = data["parsed_data"]
        expected_fields = ["character_profile", "tone", "platform", "target_audience", 
                          "visual_references", "key_message", "brand_values", "summary"]
        for field in expected_fields:
            assert field in parsed, f"Missing parsed field: {field}"
        
        print(f"✓ POST /api/agency/projects/{new_project_id}/brief - AI parsed brief successfully")
        print(f"  - character_profile: {parsed.get('character_profile', '')[:50]}...")
        print(f"  - tone: {parsed.get('tone', '')}")
        print(f"  - platform: {parsed.get('platform', '')}")
    
    def test_update_brief_fields(self, api_client):
        """PUT /api/agency/projects/{id}/brief/fields updates specific parsed fields"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/brief/fields",
            json={"tone": "humorous and playful", "platform": "YouTube Shorts"}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert data["parsed_data"]["tone"] == "humorous and playful"
        assert data["parsed_data"]["platform"] == "YouTube Shorts"
        print("✓ PUT /api/agency/projects/{id}/brief/fields updates parsed fields")


class TestCharacters:
    """Test character versioning"""
    
    def test_add_character_version(self, api_client):
        """POST /api/agency/projects/{id}/characters adds character with incrementing version"""
        payload = {
            "image_url": "https://example.com/character_v1.png",
            "notes": "Initial character design - modern look"
        }
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters",
            json=payload
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "character_id" in data
        assert "version" in data
        assert data["version"] >= 1
        assert data["status"] == "pending"
        assert data["image_url"] == payload["image_url"]
        print(f"✓ POST /api/agency/projects/{TEST_PROJECT_ID}/characters - created v{data['version']}")
        return data["character_id"]
    
    def test_list_characters(self, api_client):
        """GET /api/agency/projects/{id}/characters lists all character versions"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        if len(data) > 0:
            char = data[0]
            assert "character_id" in char
            assert "version" in char
            assert "status" in char
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/characters - {len(data)} versions")
    
    def test_update_character_status(self, api_client):
        """PUT /api/agency/projects/{id}/characters/{charId}/status updates status and tags"""
        # First add a character
        add_resp = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters",
            json={"image_url": "https://example.com/char_status_test.png", "notes": "Status test"}
        )
        assert add_resp.status_code == 200
        char_id = add_resp.json()["character_id"]
        
        # Update status
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}/status",
            json={"status": "approved", "tags": ["final", "client-approved"]}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert data["status"] == "approved"
        assert "final" in data["tags"]
        assert "client-approved" in data["tags"]
        print(f"✓ PUT /api/agency/projects/{TEST_PROJECT_ID}/characters/{char_id}/status - updated to approved")


class TestApprovalGates:
    """Test stage approval system"""
    
    def test_approve_stage_unlocks_next(self, api_client):
        """PUT /api/agency/projects/{id}/stages/brief/approve with approved=true unlocks next stage"""
        # Create a fresh project for this test
        unique_name = f"TEST_ApprovalProject_{uuid.uuid4().hex[:8]}"
        create_resp = api_client.post(f"{BASE_URL}/api/agency/projects", json={
            "name": unique_name,
            "description": "Project for approval testing"
        })
        assert create_resp.status_code == 200
        project_id = create_resp.json()["project_id"]
        
        # Approve brief stage
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{project_id}/stages/brief/approve",
            json={"approved": True, "notes": "Brief looks good"}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        # Verify brief is completed
        assert data["stages"]["brief"]["status"] == "completed"
        assert data["stages"]["brief"]["approved"] == True
        
        # Verify character stage is now active
        assert data["stages"]["character"]["status"] == "active"
        
        # Verify current_stage updated
        assert data["current_stage"] == "character"
        
        print(f"✓ PUT /api/agency/projects/{project_id}/stages/brief/approve - unlocked character stage")
    
    def test_reject_stage_sets_changes_requested(self, api_client):
        """PUT /api/agency/projects/{id}/stages/brief/approve with approved=false sets changes_requested"""
        # Create a fresh project
        unique_name = f"TEST_RejectProject_{uuid.uuid4().hex[:8]}"
        create_resp = api_client.post(f"{BASE_URL}/api/agency/projects", json={
            "name": unique_name,
            "description": "Project for rejection testing"
        })
        assert create_resp.status_code == 200
        project_id = create_resp.json()["project_id"]
        
        # Reject brief stage
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{project_id}/stages/brief/approve",
            json={"approved": False, "notes": "Need more details on target audience"}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        # Verify brief is changes_requested
        assert data["stages"]["brief"]["status"] == "changes_requested"
        assert data["stages"]["brief"]["approved"] == False
        
        # Verify current_stage stays at brief
        assert data["current_stage"] == "brief"
        
        print(f"✓ PUT /api/agency/projects/{project_id}/stages/brief/approve (rejected) - status=changes_requested")
    
    def test_invalid_stage_returns_400(self, api_client):
        """PUT /api/agency/projects/{id}/stages/invalid/approve returns 400"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/stages/invalid_stage/approve",
            json={"approved": True}
        )
        assert response.status_code == 400, f"Expected 400, got {response.status_code}"
        print("✓ PUT /api/agency/projects/{id}/stages/invalid/approve returns 400")


class TestComments:
    """Test threaded comments"""
    
    def test_add_comment(self, api_client):
        """POST /api/agency/projects/{id}/comments adds comment with author info"""
        payload = {
            "stage": "brief",
            "text": "This looks great! Just one small suggestion...",
            "mentions": []
        }
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments",
            json=payload
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "comment_id" in data
        assert data["stage"] == "brief"
        assert data["text"] == payload["text"]
        assert "author_id" in data
        assert "author_name" in data
        assert "created_at" in data
        print(f"✓ POST /api/agency/projects/{TEST_PROJECT_ID}/comments - added comment by {data['author_name']}")
    
    def test_list_comments_filtered_by_stage(self, api_client):
        """GET /api/agency/projects/{id}/comments?stage=brief returns filtered comments"""
        response = api_client.get(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments?stage=brief"
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        # All comments should be for brief stage
        for comment in data:
            assert comment["stage"] == "brief"
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/comments?stage=brief - {len(data)} comments")
    
    def test_list_all_comments(self, api_client):
        """GET /api/agency/projects/{id}/comments returns all comments"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/comments - {len(data)} total comments")


class TestMembers:
    """Test client/vendor invite system"""
    
    def test_invite_client(self, api_client):
        """POST /api/agency/members/invite invites a client"""
        unique_email = f"test_client_{uuid.uuid4().hex[:8]}@example.com"
        payload = {
            "email": unique_email,
            "role": "client",
            "name": "Test Client"
        }
        response = api_client.post(f"{BASE_URL}/api/agency/members/invite", json=payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert data["email"] == unique_email
        assert data["role"] == "client"
        assert data["status"] == "invited"
        print(f"✓ POST /api/agency/members/invite - invited client: {unique_email}")
    
    def test_invite_vendor(self, api_client):
        """POST /api/agency/members/invite invites a vendor"""
        unique_email = f"test_vendor_{uuid.uuid4().hex[:8]}@example.com"
        payload = {
            "email": unique_email,
            "role": "vendor",
            "name": "Test Vendor Studio"
        }
        response = api_client.post(f"{BASE_URL}/api/agency/members/invite", json=payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert data["email"] == unique_email
        assert data["role"] == "vendor"
        print(f"✓ POST /api/agency/members/invite - invited vendor: {unique_email}")
    
    def test_invite_duplicate_returns_400(self, api_client):
        """POST /api/agency/members/invite with existing email returns 400"""
        unique_email = f"test_dup_{uuid.uuid4().hex[:8]}@example.com"
        payload = {"email": unique_email, "role": "client", "name": "Dup Test"}
        
        # First invite
        resp1 = api_client.post(f"{BASE_URL}/api/agency/members/invite", json=payload)
        assert resp1.status_code == 200
        
        # Duplicate invite
        resp2 = api_client.post(f"{BASE_URL}/api/agency/members/invite", json=payload)
        assert resp2.status_code == 400, f"Expected 400, got {resp2.status_code}"
        print("✓ POST /api/agency/members/invite - duplicate returns 400")
    
    def test_list_clients(self, api_client):
        """GET /api/agency/clients returns client members"""
        response = api_client.get(f"{BASE_URL}/api/agency/clients")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        for member in data:
            assert member["role"] == "client"
        print(f"✓ GET /api/agency/clients - {len(data)} clients")
    
    def test_list_vendors(self, api_client):
        """GET /api/agency/vendors returns vendor members"""
        response = api_client.get(f"{BASE_URL}/api/agency/vendors")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        for member in data:
            assert member["role"] == "vendor"
        print(f"✓ GET /api/agency/vendors - {len(data)} vendors")


class TestAgencyCreate:
    """Test agency creation (for users without agency)"""
    
    def test_create_agency_returns_existing(self, api_client):
        """POST /api/agency/create returns existing agency if user already has one"""
        response = api_client.post(
            f"{BASE_URL}/api/agency/create",
            json={"name": "New Agency Name"}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        # Should return existing agency, not create new
        assert data["agency_id"] == TEST_AGENCY_ID
        print(f"✓ POST /api/agency/create - returns existing agency: {data['agency_id']}")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
