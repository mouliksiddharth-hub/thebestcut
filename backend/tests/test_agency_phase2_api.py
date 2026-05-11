"""
Agency Mode Phase 2 API Tests
Tests for Phase 2 features including:
- Storyboard: AI generate, upload, list, update scene
- Script: AI generate, list, update lines
- Production: upload files, list, delete
- Delivery: get delivery data, add timestamp review
- Template Marketplace: create, list, get, use template
- Vendor Assignment: assign vendor to stage, list assignments, vendor performance
- AI Feedback Summary: summarize project comments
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


# ============ STORYBOARD TESTS ============

class TestStoryboard:
    """Test storyboard generation, upload, and scene editing"""
    
    def test_list_storyboards(self, api_client):
        """GET /api/agency/projects/{id}/storyboards returns storyboard versions"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/storyboards")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        if len(data) > 0:
            sb = data[0]
            assert "storyboard_id" in sb
            assert "version" in sb
            assert "scenes" in sb
            assert "source" in sb  # ai_generated or uploaded
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/storyboards - {len(data)} versions")
    
    def test_generate_storyboard_ai(self, api_client):
        """POST /api/agency/projects/{id}/storyboard/generate - AI generates storyboard with 4-6 scenes"""
        # Create a fresh project for this test
        unique_name = f"TEST_StoryboardGen_{uuid.uuid4().hex[:8]}"
        create_resp = api_client.post(f"{BASE_URL}/api/agency/projects", json={
            "name": unique_name,
            "description": "Project for storyboard AI generation test"
        })
        assert create_resp.status_code == 200
        project_id = create_resp.json()["project_id"]
        
        # Submit a brief first (storyboard needs brief context)
        brief_text = "Create a 15-second video ad for a fitness app. Target: young professionals. Tone: energetic."
        api_client.post(f"{BASE_URL}/api/agency/projects/{project_id}/brief", json={"raw_text": brief_text})
        
        # Generate storyboard (this calls real GPT-4o-mini, may take 3-5 seconds)
        response = api_client.post(f"{BASE_URL}/api/agency/projects/{project_id}/storyboard/generate")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "storyboard_id" in data
        assert "scenes" in data
        assert len(data["scenes"]) >= 4, f"Expected 4-6 scenes, got {len(data['scenes'])}"
        assert data["source"] == "ai_generated"
        assert data["version"] >= 1
        
        # Verify scene structure
        scene = data["scenes"][0]
        assert "scene_number" in scene or "visual" in scene
        assert "visual" in scene
        
        print(f"✓ POST /api/agency/projects/{project_id}/storyboard/generate - {len(data['scenes'])} scenes generated")
    
    def test_update_scene(self, api_client):
        """PUT /api/agency/projects/{id}/storyboards/{sbId}/scenes/{idx} - Update scene data"""
        # Get existing storyboards
        list_resp = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/storyboards")
        assert list_resp.status_code == 200
        storyboards = list_resp.json()
        
        if len(storyboards) == 0:
            pytest.skip("No storyboards to update")
        
        sb = storyboards[-1]  # Latest version
        sb_id = sb["storyboard_id"]
        
        if len(sb.get("scenes", [])) == 0:
            pytest.skip("Storyboard has no scenes")
        
        # Update first scene
        update_data = {
            "visual": "Updated visual description for testing",
            "dialogue": "Updated dialogue text",
            "emotion": "excited"
        }
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/storyboards/{sb_id}/scenes/0",
            json=update_data
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        # Verify update
        assert data["scenes"][0]["visual"] == update_data["visual"]
        assert data["scenes"][0]["dialogue"] == update_data["dialogue"]
        print(f"✓ PUT /api/agency/projects/{TEST_PROJECT_ID}/storyboards/{sb_id}/scenes/0 - scene updated")


# ============ SCRIPT TESTS ============

class TestScript:
    """Test script generation and editing"""
    
    def test_list_scripts(self, api_client):
        """GET /api/agency/projects/{id}/scripts returns script versions"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/scripts")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        if len(data) > 0:
            script = data[0]
            assert "script_id" in script
            assert "version" in script
            assert "lines" in script
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/scripts - {len(data)} versions")
    
    def test_generate_script_ai(self, api_client):
        """POST /api/agency/projects/{id}/script/generate - AI generates script from storyboard"""
        # Create a fresh project
        unique_name = f"TEST_ScriptGen_{uuid.uuid4().hex[:8]}"
        create_resp = api_client.post(f"{BASE_URL}/api/agency/projects", json={
            "name": unique_name,
            "description": "Project for script AI generation test"
        })
        assert create_resp.status_code == 200
        project_id = create_resp.json()["project_id"]
        
        # Submit brief
        api_client.post(f"{BASE_URL}/api/agency/projects/{project_id}/brief", 
                       json={"raw_text": "Create a 15-second video ad for a coffee brand. Tone: warm and cozy."})
        
        # Generate storyboard first
        api_client.post(f"{BASE_URL}/api/agency/projects/{project_id}/storyboard/generate")
        
        # Generate script (this calls real GPT-4o-mini)
        response = api_client.post(f"{BASE_URL}/api/agency/projects/{project_id}/script/generate")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "script_id" in data
        assert "lines" in data
        assert len(data["lines"]) >= 1
        assert data["source"] == "ai_generated"
        
        # Verify line structure
        line = data["lines"][0]
        assert "dialogue" in line
        
        print(f"✓ POST /api/agency/projects/{project_id}/script/generate - {len(data['lines'])} lines generated")
    
    def test_update_script_lines(self, api_client):
        """PUT /api/agency/projects/{id}/scripts/{scriptId} - Update script lines"""
        # Get existing scripts
        list_resp = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/scripts")
        assert list_resp.status_code == 200
        scripts = list_resp.json()
        
        if len(scripts) == 0:
            pytest.skip("No scripts to update")
        
        script = scripts[0]  # Latest version
        script_id = script["script_id"]
        
        # Update lines
        updated_lines = script.get("lines", [])
        if len(updated_lines) > 0:
            updated_lines[0]["dialogue"] = "Updated dialogue for testing"
        
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/scripts/{script_id}",
            json={"lines": updated_lines, "notes": "Updated via test"}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert data["notes"] == "Updated via test"
        print(f"✓ PUT /api/agency/projects/{TEST_PROJECT_ID}/scripts/{script_id} - script updated")


# ============ PRODUCTION TESTS ============

class TestProduction:
    """Test production file upload and management"""
    
    def test_list_production_files(self, api_client):
        """GET /api/agency/projects/{id}/production returns production files"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/production")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        if len(data) > 0:
            file = data[0]
            assert "file_id" in file
            assert "file_url" in file
            assert "file_type" in file
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/production - {len(data)} files")
    
    def test_upload_and_delete_production_file(self, api_client):
        """POST /api/agency/projects/{id}/production/upload and DELETE"""
        # Create a test file (small text file as placeholder)
        import io
        test_content = b"Test video content placeholder"
        files = {
            'file': ('test_video.mp4', io.BytesIO(test_content), 'video/mp4')
        }
        data = {
            'file_type': 'video',
            'notes': 'Test upload from API test'
        }
        
        # Remove Content-Type header for multipart upload
        headers = {"Authorization": f"Bearer {AUTH_TOKEN}"}
        
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/production/upload",
            files=files,
            data=data,
            headers=headers
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        upload_data = response.json()
        
        assert "file_id" in upload_data
        assert upload_data["file_type"] == "video"
        assert upload_data["notes"] == "Test upload from API test"
        file_id = upload_data["file_id"]
        print(f"✓ POST /api/agency/projects/{TEST_PROJECT_ID}/production/upload - uploaded {file_id}")
        
        # Delete the file
        del_response = api_client.delete(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/production/{file_id}"
        )
        assert del_response.status_code == 200, f"Expected 200, got {del_response.status_code}"
        assert del_response.json()["deleted"] == True
        print(f"✓ DELETE /api/agency/projects/{TEST_PROJECT_ID}/production/{file_id} - deleted")


# ============ DELIVERY TESTS ============

class TestDelivery:
    """Test delivery stage with video review"""
    
    def test_get_delivery(self, api_client):
        """GET /api/agency/projects/{id}/delivery returns delivery data"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/delivery")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert "project" in data
        assert "video_files" in data
        assert "reviews" in data
        assert "is_approved" in data
        
        assert isinstance(data["video_files"], list)
        assert isinstance(data["reviews"], list)
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/delivery - {len(data['video_files'])} videos, {len(data['reviews'])} reviews")
    
    def test_add_delivery_review(self, api_client):
        """POST /api/agency/projects/{id}/delivery/review - Add timestamp review comment"""
        review_data = {
            "timestamp": 5.5,
            "text": "Great transition here! Consider adding a fade effect.",
            "type": "comment"
        }
        
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/delivery/review",
            json=review_data
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "review_id" in data
        assert data["timestamp"] == 5.5
        assert data["text"] == review_data["text"]
        assert "author_id" in data
        assert "author_name" in data
        print(f"✓ POST /api/agency/projects/{TEST_PROJECT_ID}/delivery/review - added review at {data['timestamp']}s")


# ============ TEMPLATE MARKETPLACE TESTS ============

class TestTemplateMarketplace:
    """Test template creation, browsing, and usage"""
    
    def test_list_templates(self, api_client):
        """GET /api/agency/templates returns marketplace templates"""
        response = api_client.get(f"{BASE_URL}/api/agency/templates")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        if len(data) > 0:
            tmpl = data[0]
            assert "template_id" in tmpl
            assert "name" in tmpl
            assert "category" in tmpl
            assert "brief_template" in tmpl
        print(f"✓ GET /api/agency/templates - {len(data)} templates")
    
    def test_list_templates_with_category_filter(self, api_client):
        """GET /api/agency/templates?category=ugc filters by category"""
        response = api_client.get(f"{BASE_URL}/api/agency/templates?category=ugc")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        for tmpl in data:
            assert tmpl["category"] == "ugc"
        print(f"✓ GET /api/agency/templates?category=ugc - {len(data)} UGC templates")
    
    def test_get_template_detail(self, api_client):
        """GET /api/agency/templates/{id} returns template detail"""
        # First get list to find a template
        list_resp = api_client.get(f"{BASE_URL}/api/agency/templates")
        templates = list_resp.json()
        
        if len(templates) == 0:
            pytest.skip("No templates to get")
        
        template_id = templates[0]["template_id"]
        
        response = api_client.get(f"{BASE_URL}/api/agency/templates/{template_id}")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert data["template_id"] == template_id
        assert "brief_template" in data
        assert "storyboard_template" in data
        assert "script_template" in data
        print(f"✓ GET /api/agency/templates/{template_id} - got template: {data['name']}")
    
    def test_get_nonexistent_template(self, api_client):
        """GET /api/agency/templates/{invalid_id} returns 404"""
        response = api_client.get(f"{BASE_URL}/api/agency/templates/nonexistent_template")
        assert response.status_code == 404, f"Expected 404, got {response.status_code}"
        print("✓ GET /api/agency/templates/nonexistent returns 404")
    
    def test_create_template_from_project(self, api_client):
        """POST /api/agency/templates - Create template from project"""
        template_data = {
            "name": f"TEST_Template_{uuid.uuid4().hex[:8]}",
            "description": "Test template created from API test",
            "category": "product",
            "tags": ["test", "api"],
            "price": 0,
            "project_id": TEST_PROJECT_ID
        }
        
        response = api_client.post(f"{BASE_URL}/api/agency/templates", json=template_data)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "template_id" in data
        assert data["name"] == template_data["name"]
        assert data["category"] == "product"
        assert data["source_project_id"] == TEST_PROJECT_ID
        assert "brief_template" in data
        assert "storyboard_template" in data
        assert "script_template" in data
        print(f"✓ POST /api/agency/templates - created template: {data['template_id']}")
        return data["template_id"]
    
    def test_use_template_creates_project(self, api_client):
        """POST /api/agency/templates/{id}/use - Clone template into new project"""
        # Get existing template
        list_resp = api_client.get(f"{BASE_URL}/api/agency/templates")
        templates = list_resp.json()
        
        if len(templates) == 0:
            pytest.skip("No templates to use")
        
        template_id = templates[0]["template_id"]
        
        use_data = {
            "name": f"TEST_FromTemplate_{uuid.uuid4().hex[:8]}",
            "client_name": "Test Client from Template"
        }
        
        response = api_client.post(f"{BASE_URL}/api/agency/templates/{template_id}/use", json=use_data)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "project_id" in data
        assert data["name"] == use_data["name"]
        assert data["from_template"] == template_id
        
        # Verify brief was cloned
        brief_resp = api_client.get(f"{BASE_URL}/api/agency/projects/{data['project_id']}/brief")
        brief = brief_resp.json()
        assert "brief_id" in brief or "parsed_data" in brief
        
        print(f"✓ POST /api/agency/templates/{template_id}/use - created project: {data['project_id']}")


# ============ VENDOR ASSIGNMENT TESTS ============

class TestVendorAssignment:
    """Test vendor assignment to pipeline stages"""
    
    def test_assign_vendor_to_stage(self, api_client):
        """PUT /api/agency/projects/{id}/stages/{stage}/assign - Assign vendor to stage"""
        # First invite a vendor if needed
        vendor_email = f"test_vendor_{uuid.uuid4().hex[:8]}@example.com"
        api_client.post(f"{BASE_URL}/api/agency/members/invite", json={
            "email": vendor_email,
            "role": "vendor",
            "name": "Test Vendor for Assignment"
        })
        
        # Assign vendor to script stage
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/stages/script/assign",
            json={"vendor_email": vendor_email}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "assignment_id" in data
        assert data["stage"] == "script"
        assert data["vendor_email"] == vendor_email
        assert data["status"] == "assigned"
        print(f"✓ PUT /api/agency/projects/{TEST_PROJECT_ID}/stages/script/assign - assigned {vendor_email}")
    
    def test_list_assignments(self, api_client):
        """GET /api/agency/projects/{id}/assignments - List vendor assignments"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/assignments")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert isinstance(data, list)
        if len(data) > 0:
            assignment = data[0]
            assert "assignment_id" in assignment
            assert "stage" in assignment
            assert "vendor_email" in assignment
        print(f"✓ GET /api/agency/projects/{TEST_PROJECT_ID}/assignments - {len(data)} assignments")
    
    def test_invalid_stage_assignment(self, api_client):
        """PUT /api/agency/projects/{id}/stages/invalid/assign returns 400"""
        response = api_client.put(
            f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/stages/invalid_stage/assign",
            json={"vendor_email": "test@example.com"}
        )
        assert response.status_code == 400, f"Expected 400, got {response.status_code}"
        print("✓ PUT /api/agency/projects/{id}/stages/invalid/assign returns 400")
    
    def test_vendor_performance(self, api_client):
        """GET /api/agency/vendors/{email}/performance - Get vendor performance stats"""
        # First get a vendor
        vendors_resp = api_client.get(f"{BASE_URL}/api/agency/vendors")
        vendors = vendors_resp.json()
        
        if len(vendors) == 0:
            pytest.skip("No vendors to check performance")
        
        vendor_email = vendors[0]["email"]
        
        response = api_client.get(f"{BASE_URL}/api/agency/vendors/{vendor_email}/performance")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert data["vendor_email"] == vendor_email
        assert "total_assignments" in data
        assert "completed" in data
        assert "in_progress" in data
        assert "assignments" in data
        print(f"✓ GET /api/agency/vendors/{vendor_email}/performance - {data['total_assignments']} total assignments")


# ============ AI FEEDBACK SUMMARY TESTS ============

class TestFeedbackSummary:
    """Test AI feedback summarization"""
    
    def test_generate_feedback_summary(self, api_client):
        """POST /api/agency/projects/{id}/feedback-summary - AI summarizes project comments"""
        # First add some comments to summarize
        comments = [
            {"stage": "brief", "text": "The target audience description is great!", "mentions": []},
            {"stage": "brief", "text": "Can we add more details about the visual style?", "mentions": []},
            {"stage": "character", "text": "Love the character design, very relatable", "mentions": []}
        ]
        
        for comment in comments:
            api_client.post(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/comments", json=comment)
        
        # Generate summary (this calls real GPT-4o-mini)
        response = api_client.post(f"{BASE_URL}/api/agency/projects/{TEST_PROJECT_ID}/feedback-summary")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "summary" in data
        assert "key_themes" in data
        assert "action_items" in data
        
        print(f"✓ POST /api/agency/projects/{TEST_PROJECT_ID}/feedback-summary - summary generated")
        print(f"  - Summary: {data['summary'][:100]}...")
        if data.get("key_themes"):
            print(f"  - Key themes: {data['key_themes']}")
    
    def test_feedback_summary_no_comments(self, api_client):
        """POST /api/agency/projects/{id}/feedback-summary with no comments"""
        # Create a fresh project with no comments
        unique_name = f"TEST_NoComments_{uuid.uuid4().hex[:8]}"
        create_resp = api_client.post(f"{BASE_URL}/api/agency/projects", json={
            "name": unique_name,
            "description": "Project with no comments"
        })
        project_id = create_resp.json()["project_id"]
        
        response = api_client.post(f"{BASE_URL}/api/agency/projects/{project_id}/feedback-summary")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert "summary" in data
        assert "No feedback" in data["summary"] or len(data.get("key_themes", [])) == 0
        print(f"✓ POST /api/agency/projects/{project_id}/feedback-summary (no comments) - handled gracefully")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
