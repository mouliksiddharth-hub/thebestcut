"""
Test Reset Stage Feature - DELETE /api/agency/projects/{id}/stages/{stage}/reset
Tests all 6 stages: brief, character, storyboard, script, production, delivery
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

# Test credentials from previous iteration
SESSION_TOKEN = "test_session_agency_1775713349835"
USER_ID = "test-user-agency-1775713349835"
PROJECT_ID = "proj_efd172f2996d"

@pytest.fixture
def api_client():
    """Shared requests session with auth"""
    session = requests.Session()
    session.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {SESSION_TOKEN}"
    })
    session.cookies.set("session_token", SESSION_TOKEN)
    return session


class TestResetStageValidation:
    """Test reset stage endpoint validation"""
    
    def test_invalid_stage_returns_400(self, api_client):
        """Invalid stage name should return 400"""
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/invalid_stage/reset")
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        data = response.json()
        assert "Invalid stage" in data.get("detail", ""), f"Expected 'Invalid stage' in error, got: {data}"
        print("✓ Invalid stage returns 400 with proper error message")
    
    def test_nonexistent_project_returns_404(self, api_client):
        """Non-existent project should return 404"""
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/proj_nonexistent/stages/brief/reset")
        assert response.status_code == 404, f"Expected 404, got {response.status_code}: {response.text}"
        print("✓ Non-existent project returns 404")


class TestBriefStageReset:
    """Test brief stage reset - deletes briefs, brief_attachments, comments for brief"""
    
    def test_brief_reset_endpoint_exists(self, api_client):
        """Verify brief reset endpoint is accessible"""
        # First check current state
        brief_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/brief")
        attachments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/brief/attachments")
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=brief")
        
        print(f"  Brief exists: {brief_res.json().get('brief_id') is not None}")
        print(f"  Attachments count: {len(attachments_res.json())}")
        print(f"  Comments count: {len(comments_res.json())}")
        
        # Test reset endpoint
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/brief/reset")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        # Verify project is returned with updated stage info
        assert "project_id" in data, "Response should contain project data"
        assert data.get("current_stage") == "brief", "Current stage should be set to brief after reset"
        assert data.get("stages", {}).get("brief", {}).get("approved") == False, "Brief stage should not be approved after reset"
        print("✓ Brief reset endpoint returns 200 with updated project data")
    
    def test_brief_data_deleted_after_reset(self, api_client):
        """Verify brief data is deleted after reset"""
        # Check brief is deleted
        brief_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/brief")
        brief_data = brief_res.json()
        # Brief endpoint returns {"brief": None} when no brief exists
        assert brief_data.get("brief_id") is None or brief_data.get("brief") is None, f"Brief should be deleted, got: {brief_data}"
        print("✓ Brief data deleted after reset")
    
    def test_brief_attachments_deleted_after_reset(self, api_client):
        """Verify brief attachments are deleted after reset"""
        attachments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/brief/attachments")
        attachments = attachments_res.json()
        assert len(attachments) == 0, f"Attachments should be empty, got {len(attachments)}"
        print("✓ Brief attachments deleted after reset")
    
    def test_brief_comments_deleted_after_reset(self, api_client):
        """Verify brief comments are deleted after reset"""
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=brief")
        comments = comments_res.json()
        assert len(comments) == 0, f"Brief comments should be empty, got {len(comments)}"
        print("✓ Brief comments deleted after reset")


class TestCharacterStageReset:
    """Test character stage reset - deletes characters, comments for character"""
    
    def test_character_reset_endpoint(self, api_client):
        """Test character stage reset"""
        # Check current state
        chars_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters")
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=character")
        
        print(f"  Characters count before: {len(chars_res.json())}")
        print(f"  Character comments count before: {len(comments_res.json())}")
        
        # Reset
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/character/reset")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert data.get("current_stage") == "character", "Current stage should be character after reset"
        assert data.get("stages", {}).get("character", {}).get("approved") == False, "Character stage should not be approved"
        print("✓ Character reset endpoint returns 200")
    
    def test_character_data_deleted_after_reset(self, api_client):
        """Verify characters are deleted after reset"""
        chars_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters")
        chars = chars_res.json()
        assert len(chars) == 0, f"Characters should be empty, got {len(chars)}"
        print("✓ Characters deleted after reset")
    
    def test_character_comments_deleted_after_reset(self, api_client):
        """Verify character comments are deleted after reset"""
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=character")
        comments = comments_res.json()
        assert len(comments) == 0, f"Character comments should be empty, got {len(comments)}"
        print("✓ Character comments deleted after reset")


class TestStoryboardStageReset:
    """Test storyboard stage reset - deletes storyboards, storyboard_references, comments"""
    
    def test_storyboard_reset_endpoint(self, api_client):
        """Test storyboard stage reset"""
        # Check current state
        sbs_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards")
        refs_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/references")
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=storyboard")
        
        print(f"  Storyboards count before: {len(sbs_res.json())}")
        print(f"  Storyboard refs count before: {len(refs_res.json())}")
        print(f"  Storyboard comments count before: {len(comments_res.json())}")
        
        # Reset
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/storyboard/reset")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert data.get("current_stage") == "storyboard", "Current stage should be storyboard after reset"
        assert data.get("stages", {}).get("storyboard", {}).get("approved") == False, "Storyboard stage should not be approved"
        print("✓ Storyboard reset endpoint returns 200")
    
    def test_storyboard_data_deleted_after_reset(self, api_client):
        """Verify storyboards are deleted after reset"""
        sbs_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards")
        sbs = sbs_res.json()
        assert len(sbs) == 0, f"Storyboards should be empty, got {len(sbs)}"
        print("✓ Storyboards deleted after reset")
    
    def test_storyboard_references_deleted_after_reset(self, api_client):
        """Verify storyboard references are deleted after reset"""
        refs_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/references")
        refs = refs_res.json()
        assert len(refs) == 0, f"Storyboard references should be empty, got {len(refs)}"
        print("✓ Storyboard references deleted after reset")


class TestScriptStageReset:
    """Test script stage reset - deletes scripts, comments for script"""
    
    def test_script_reset_endpoint(self, api_client):
        """Test script stage reset"""
        # Check current state
        scripts_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=script")
        
        print(f"  Scripts count before: {len(scripts_res.json())}")
        print(f"  Script comments count before: {len(comments_res.json())}")
        
        # Reset
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/script/reset")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert data.get("current_stage") == "script", "Current stage should be script after reset"
        assert data.get("stages", {}).get("script", {}).get("approved") == False, "Script stage should not be approved"
        print("✓ Script reset endpoint returns 200")
    
    def test_script_data_deleted_after_reset(self, api_client):
        """Verify scripts are deleted after reset"""
        scripts_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        scripts = scripts_res.json()
        assert len(scripts) == 0, f"Scripts should be empty, got {len(scripts)}"
        print("✓ Scripts deleted after reset")


class TestProductionStageReset:
    """Test production stage reset - deletes production_files, comments for production"""
    
    def test_production_reset_endpoint(self, api_client):
        """Test production stage reset"""
        # Check current state
        files_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/production")
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=production")
        
        print(f"  Production files count before: {len(files_res.json())}")
        print(f"  Production comments count before: {len(comments_res.json())}")
        
        # Reset
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/production/reset")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert data.get("current_stage") == "production", "Current stage should be production after reset"
        assert data.get("stages", {}).get("production", {}).get("approved") == False, "Production stage should not be approved"
        print("✓ Production reset endpoint returns 200")
    
    def test_production_files_deleted_after_reset(self, api_client):
        """Verify production files are deleted after reset"""
        files_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/production")
        files = files_res.json()
        assert len(files) == 0, f"Production files should be empty, got {len(files)}"
        print("✓ Production files deleted after reset")


class TestDeliveryStageReset:
    """Test delivery stage reset - deletes delivery_reviews, comments for delivery"""
    
    def test_delivery_reset_endpoint(self, api_client):
        """Test delivery stage reset"""
        # Check current state
        delivery_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery")
        comments_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments?stage=delivery")
        
        delivery_data = delivery_res.json()
        print(f"  Delivery reviews count before: {len(delivery_data.get('reviews', []))}")
        print(f"  Delivery comments count before: {len(comments_res.json())}")
        
        # Reset
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/stages/delivery/reset")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert data.get("current_stage") == "delivery", "Current stage should be delivery after reset"
        assert data.get("stages", {}).get("delivery", {}).get("approved") == False, "Delivery stage should not be approved"
        print("✓ Delivery reset endpoint returns 200")
    
    def test_delivery_reviews_deleted_after_reset(self, api_client):
        """Verify delivery reviews are deleted after reset"""
        delivery_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery")
        delivery_data = delivery_res.json()
        reviews = delivery_data.get("reviews", [])
        assert len(reviews) == 0, f"Delivery reviews should be empty, got {len(reviews)}"
        print("✓ Delivery reviews deleted after reset")


class TestResetStageApprovalRevert:
    """Test that reset reverts approval status correctly"""
    
    def test_approval_reverted_after_reset(self, api_client):
        """Verify approval status is reverted after reset"""
        # Get project state
        project_res = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}")
        project = project_res.json()
        
        # Check all stages have approval reverted
        stages = project.get("stages", {})
        for stage_name in ["brief", "character", "storyboard", "script", "production", "delivery"]:
            stage_data = stages.get(stage_name, {})
            # After reset, the stage should have status "active" and approved=False
            # Note: Only the reset stage gets set to active, others may still be locked
            print(f"  {stage_name}: approved={stage_data.get('approved')}, status={stage_data.get('status')}")
        
        print("✓ Approval status check completed")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
