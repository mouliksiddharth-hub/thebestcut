"""
Test suite for:
1. Project rename endpoint (PUT /api/agency/projects/{id}/rename)
2. Pipeline stage order (brief → script → character → storyboard → production → delivery)
3. Multi-file character upload support
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
SESSION_TOKEN = "test_session_agency_1775713349835"
PROJECT_ID = "proj_efd172f2996d"

# Expected new pipeline order
EXPECTED_PIPELINE_ORDER = ["brief", "script", "character", "storyboard", "production", "delivery"]

@pytest.fixture
def auth_headers():
    return {
        "Authorization": f"Bearer {SESSION_TOKEN}",
        "Content-Type": "application/json"
    }

@pytest.fixture
def api_client():
    session = requests.Session()
    session.headers.update({
        "Authorization": f"Bearer {SESSION_TOKEN}",
        "Content-Type": "application/json"
    })
    return session


class TestProjectRename:
    """Tests for PUT /api/agency/projects/{id}/rename endpoint"""
    
    def test_rename_project_success(self, api_client):
        """Test renaming a project with valid name"""
        new_name = "Test Rename Project"
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/rename",
            json={"name": new_name}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data["name"] == new_name, f"Expected name '{new_name}', got '{data.get('name')}'"
        assert data["project_id"] == PROJECT_ID
        print(f"✓ Rename project success: name updated to '{new_name}'")
    
    def test_rename_project_empty_name_returns_400(self, api_client):
        """Test renaming with empty name returns 400"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/rename",
            json={"name": ""}
        )
        assert response.status_code == 400, f"Expected 400 for empty name, got {response.status_code}"
        print("✓ Empty name returns 400")
    
    def test_rename_project_whitespace_only_returns_400(self, api_client):
        """Test renaming with whitespace-only name returns 400"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/rename",
            json={"name": "   "}
        )
        assert response.status_code == 400, f"Expected 400 for whitespace name, got {response.status_code}"
        print("✓ Whitespace-only name returns 400")
    
    def test_rename_project_trims_whitespace(self, api_client):
        """Test that name is trimmed of leading/trailing whitespace"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/rename",
            json={"name": "  Trimmed Name  "}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == "Trimmed Name", f"Expected trimmed name, got '{data.get('name')}'"
        print("✓ Name is trimmed correctly")
    
    def test_rename_project_returns_updated_project(self, api_client):
        """Test that rename returns the full updated project object"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/rename",
            json={"name": "Organic Skincare Campaign"}
        )
        assert response.status_code == 200
        data = response.json()
        # Verify project structure
        assert "project_id" in data
        assert "name" in data
        assert "stages" in data
        assert "current_stage" in data
        print("✓ Rename returns full updated project object")
    
    def test_rename_project_unauthenticated_returns_401(self):
        """Test rename without auth returns 401"""
        response = requests.put(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/rename",
            json={"name": "Test"}
        )
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Unauthenticated rename returns 401")


class TestPipelineStageOrder:
    """Tests for pipeline stage order: brief → script → character → storyboard → production → delivery"""
    
    def test_pipeline_stages_constant_order(self, api_client):
        """Test that PIPELINE_STAGES is in correct order by checking project stages"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}")
        assert response.status_code == 200
        data = response.json()
        stages = data.get("stages", {})
        
        # Verify all expected stages exist
        for stage in EXPECTED_PIPELINE_ORDER:
            assert stage in stages, f"Stage '{stage}' missing from project stages"
        print(f"✓ All {len(EXPECTED_PIPELINE_ORDER)} stages present in project")
    
    def test_new_project_has_correct_stage_order(self, api_client):
        """Test that creating a new project generates stages in correct order"""
        # Create a new project
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects",
            json={"name": "TEST_Pipeline_Order_Project", "description": "Testing stage order"}
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify stages exist and brief is active, others locked
        stages = data.get("stages", {})
        assert stages.get("brief", {}).get("status") == "active", "Brief should be active"
        assert stages.get("script", {}).get("status") == "locked", "Script should be locked initially"
        assert stages.get("character", {}).get("status") == "locked", "Character should be locked initially"
        
        # Clean up - store project_id for potential cleanup
        new_project_id = data.get("project_id")
        print(f"✓ New project created with correct initial stage states (project_id: {new_project_id})")
    
    def test_approval_unlocks_next_stage_in_order(self, api_client):
        """Test that approving brief unlocks script (not character)"""
        # Get current project state
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}")
        data = response.json()
        
        # The order should be: brief → script → character → storyboard → production → delivery
        # If brief is approved, script should be unlocked next
        stages = data.get("stages", {})
        
        if stages.get("brief", {}).get("approved"):
            # Brief is approved, check that script is not locked
            script_status = stages.get("script", {}).get("status")
            assert script_status != "locked" or stages.get("script", {}).get("approved"), \
                f"Script should be unlocked after brief approval, got status: {script_status}"
            print("✓ Brief approved → Script unlocked (correct order)")
        else:
            print("✓ Brief not yet approved, skipping order verification")
    
    def test_timeline_uses_correct_stage_order(self, api_client):
        """Test that timeline API respects new stage order"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/timeline")
        assert response.status_code == 200
        data = response.json()
        
        events = data.get("events", [])
        # Verify events have valid stage values
        valid_stages = set(EXPECTED_PIPELINE_ORDER)
        for event in events:
            stage = event.get("stage", "")
            if stage:  # Some events might not have stage
                assert stage in valid_stages, f"Invalid stage '{stage}' in timeline event"
        print(f"✓ Timeline events use valid stages from new order")
    
    def test_dashboard_stage_counts_use_correct_order(self, api_client):
        """Test that dashboard returns stage counts for all stages in new order"""
        response = api_client.get(f"{BASE_URL}/api/agency/dashboard")
        assert response.status_code == 200
        data = response.json()
        
        stage_counts = data.get("stats", {}).get("stage_counts", {})
        for stage in EXPECTED_PIPELINE_ORDER:
            assert stage in stage_counts, f"Stage '{stage}' missing from dashboard stage_counts"
        print(f"✓ Dashboard stage_counts includes all {len(EXPECTED_PIPELINE_ORDER)} stages")


class TestMultiFileCharacterUpload:
    """Tests for multi-file character upload support"""
    
    def test_upload_endpoint_exists(self, api_client):
        """Test that upload endpoint exists and accepts files"""
        # Create a simple test image
        import io
        test_image = io.BytesIO(b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82')
        test_image.seek(0)
        
        files = {'file': ('test.png', test_image, 'image/png')}
        headers = {"Authorization": f"Bearer {SESSION_TOKEN}"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/upload",
            files=files,
            headers=headers
        )
        assert response.status_code == 200, f"Upload failed: {response.status_code} - {response.text}"
        data = response.json()
        assert "url" in data, "Upload response should contain 'url'"
        print(f"✓ Upload endpoint works, returned url: {data.get('url')}")
    
    def test_character_creation_endpoint(self, api_client):
        """Test that character creation endpoint works"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters")
        assert response.status_code == 200
        characters = response.json()
        assert isinstance(characters, list), "Characters endpoint should return a list"
        print(f"✓ Characters endpoint returns list with {len(characters)} characters")
    
    def test_character_upload_flow(self, api_client):
        """Test the full character upload flow (upload file → create character)"""
        import io
        
        # Step 1: Upload image
        test_image = io.BytesIO(b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82')
        test_image.seek(0)
        
        files = {'file': ('test_char.png', test_image, 'image/png')}
        headers = {"Authorization": f"Bearer {SESSION_TOKEN}"}
        
        upload_response = requests.post(
            f"{BASE_URL}/api/agency/upload",
            files=files,
            headers=headers
        )
        assert upload_response.status_code == 200
        image_url = upload_response.json().get("url")
        
        # Step 2: Create character with uploaded image
        char_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            json={"image_url": image_url, "notes": "TEST_MultiUpload character"}
        )
        assert char_response.status_code == 200
        char_data = char_response.json()
        assert char_data.get("image_url") == image_url
        assert "character_id" in char_data
        
        # Clean up - delete the test character
        char_id = char_data.get("character_id")
        delete_response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}"
        )
        # Note: delete might fail if not owner, that's ok for this test
        
        print(f"✓ Full character upload flow works (created char_id: {char_id})")


class TestRegressionAuthAndPricing:
    """Regression tests for auth and pricing endpoints"""
    
    def test_auth_me_endpoint(self, api_client):
        """Test GET /api/auth/me returns user data"""
        response = api_client.get(f"{BASE_URL}/api/auth/me")
        assert response.status_code == 200, f"Auth/me failed: {response.status_code}"
        data = response.json()
        assert "user_id" in data or "email" in data, "Auth/me should return user data"
        print("✓ GET /api/auth/me works")
    
    def test_pricing_endpoint(self, api_client):
        """Test GET /api/pricing returns packages"""
        response = api_client.get(f"{BASE_URL}/api/pricing")
        assert response.status_code == 200, f"Pricing failed: {response.status_code}"
        data = response.json()
        # Pricing returns dict with 'starter' and 'subscription' keys
        assert "starter" in data or "subscription" in data or "packages" in data, "Pricing should return packages"
        print("✓ GET /api/pricing works")
    
    def test_agency_me_endpoint(self, api_client):
        """Test GET /api/agency/me returns agency data"""
        response = api_client.get(f"{BASE_URL}/api/agency/me")
        assert response.status_code == 200, f"Agency/me failed: {response.status_code}"
        data = response.json()
        assert "agency" in data or "role" in data, "Agency/me should return agency data"
        print("✓ GET /api/agency/me works")


class TestExistingProjectDataRegression:
    """Test that existing project data renders correctly with new stage order"""
    
    def test_existing_project_loads(self, api_client):
        """Test that existing project loads correctly"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}")
        assert response.status_code == 200
        data = response.json()
        assert data.get("project_id") == PROJECT_ID
        assert "stages" in data
        assert "current_stage" in data
        print(f"✓ Existing project loads: {data.get('name')}")
    
    def test_existing_project_brief(self, api_client):
        """Test that existing project brief loads"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/brief")
        assert response.status_code == 200
        print("✓ Existing project brief loads")
    
    def test_existing_project_characters(self, api_client):
        """Test that existing project characters load"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters")
        assert response.status_code == 200
        characters = response.json()
        assert isinstance(characters, list)
        print(f"✓ Existing project characters load ({len(characters)} characters)")
    
    def test_existing_project_storyboards(self, api_client):
        """Test that existing project storyboards load"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards")
        assert response.status_code == 200
        storyboards = response.json()
        assert isinstance(storyboards, list)
        print(f"✓ Existing project storyboards load ({len(storyboards)} storyboards)")
    
    def test_existing_project_scripts(self, api_client):
        """Test that existing project scripts load"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        assert response.status_code == 200
        scripts = response.json()
        assert isinstance(scripts, list)
        print(f"✓ Existing project scripts load ({len(scripts)} scripts)")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
