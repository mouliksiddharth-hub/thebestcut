"""
Test Delete Functionality for Storyboard Versions, Script Versions, and Delivery Review Comments
Tests the new delete endpoints added for:
- DELETE /api/agency/projects/{id}/storyboards/{sb_id} - only creator can delete, locked storyboards cannot be deleted
- DELETE /api/agency/projects/{id}/scripts/{script_id} - only creator can delete, locked scripts cannot be deleted
- DELETE /api/agency/projects/{id}/delivery/reviews/{review_id} - only author can delete
"""

import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

# Test credentials from previous iterations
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


class TestStoryboardDelete:
    """Tests for DELETE /api/agency/projects/{id}/storyboards/{sb_id}"""
    
    def test_delete_nonexistent_storyboard_returns_404(self, api_client):
        """Deleting a non-existent storyboard should return 404"""
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/sb_nonexistent123")
        assert response.status_code == 404
        data = response.json()
        assert "not found" in data.get("detail", "").lower()
        print("✓ Non-existent storyboard returns 404")
    
    def test_create_and_delete_storyboard(self, api_client):
        """Create a storyboard, then delete it - should succeed for creator"""
        # First generate a storyboard
        gen_response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/generate")
        if gen_response.status_code != 200:
            pytest.skip("Could not generate storyboard for testing")
        
        sb_data = gen_response.json()
        sb_id = sb_data.get("storyboard_id")
        assert sb_id is not None, "Storyboard ID should be returned"
        print(f"✓ Created storyboard {sb_id}")
        
        # Now delete it
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}")
        assert del_response.status_code == 200
        data = del_response.json()
        assert data.get("deleted") == True
        print(f"✓ Successfully deleted storyboard {sb_id}")
        
        # Verify it's gone
        list_response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards")
        storyboards = list_response.json()
        sb_ids = [s.get("storyboard_id") for s in storyboards]
        assert sb_id not in sb_ids, "Deleted storyboard should not appear in list"
        print("✓ Deleted storyboard no longer in list")
    
    def test_cannot_delete_locked_storyboard(self, api_client):
        """Locked storyboards cannot be deleted - should return 400"""
        # First generate a storyboard
        gen_response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/generate")
        if gen_response.status_code != 200:
            pytest.skip("Could not generate storyboard for testing")
        
        sb_data = gen_response.json()
        sb_id = sb_data.get("storyboard_id")
        print(f"✓ Created storyboard {sb_id}")
        
        # Lock it
        lock_response = api_client.put(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}/lock")
        assert lock_response.status_code == 200
        print(f"✓ Locked storyboard {sb_id}")
        
        # Try to delete - should fail with 400
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}")
        assert del_response.status_code == 400
        data = del_response.json()
        assert "locked" in data.get("detail", "").lower()
        print("✓ Cannot delete locked storyboard (returns 400)")
        
        # Cleanup: unlock by locking another (or leave as is)


class TestScriptDelete:
    """Tests for DELETE /api/agency/projects/{id}/scripts/{script_id}"""
    
    def test_delete_nonexistent_script_returns_404(self, api_client):
        """Deleting a non-existent script should return 404"""
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/scr_nonexistent123")
        assert response.status_code == 404
        data = response.json()
        assert "not found" in data.get("detail", "").lower()
        print("✓ Non-existent script returns 404")
    
    def test_create_and_delete_script(self, api_client):
        """Create a script, then delete it - should succeed for creator"""
        # First generate a script
        gen_response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/generate")
        if gen_response.status_code != 200:
            pytest.skip("Could not generate script for testing")
        
        script_data = gen_response.json()
        script_id = script_data.get("script_id")
        assert script_id is not None, "Script ID should be returned"
        print(f"✓ Created script {script_id}")
        
        # Now delete it
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_id}")
        assert del_response.status_code == 200
        data = del_response.json()
        assert data.get("deleted") == True
        print(f"✓ Successfully deleted script {script_id}")
        
        # Verify it's gone
        list_response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts")
        scripts = list_response.json()
        script_ids = [s.get("script_id") for s in scripts]
        assert script_id not in script_ids, "Deleted script should not appear in list"
        print("✓ Deleted script no longer in list")
    
    def test_cannot_delete_locked_script(self, api_client):
        """Locked scripts cannot be deleted - should return 400"""
        # First generate a script
        gen_response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/generate")
        if gen_response.status_code != 200:
            pytest.skip("Could not generate script for testing")
        
        script_data = gen_response.json()
        script_id = script_data.get("script_id")
        print(f"✓ Created script {script_id}")
        
        # Lock it
        lock_response = api_client.put(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_id}/lock")
        assert lock_response.status_code == 200
        print(f"✓ Locked script {script_id}")
        
        # Try to delete - should fail with 400
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_id}")
        assert del_response.status_code == 400
        data = del_response.json()
        assert "locked" in data.get("detail", "").lower()
        print("✓ Cannot delete locked script (returns 400)")


class TestDeliveryReviewDelete:
    """Tests for DELETE /api/agency/projects/{id}/delivery/reviews/{review_id}"""
    
    def test_delete_nonexistent_review_returns_404(self, api_client):
        """Deleting a non-existent review should return 404"""
        response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery/reviews/rev_nonexistent123")
        assert response.status_code == 404
        data = response.json()
        assert "not found" in data.get("detail", "").lower()
        print("✓ Non-existent review returns 404")
    
    def test_create_and_delete_review(self, api_client):
        """Create a delivery review, then delete it - should succeed for author"""
        # First create a review
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery/review",
            json={"text": "Test review for deletion", "timestamp": 5.0, "type": "comment"}
        )
        if create_response.status_code != 200:
            pytest.skip("Could not create delivery review for testing")
        
        review_data = create_response.json()
        review_id = review_data.get("review_id")
        assert review_id is not None, "Review ID should be returned"
        print(f"✓ Created delivery review {review_id}")
        
        # Now delete it
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery/reviews/{review_id}")
        assert del_response.status_code == 200
        data = del_response.json()
        assert data.get("deleted") == True
        print(f"✓ Successfully deleted review {review_id}")
        
        # Verify it's gone
        delivery_response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery")
        delivery_data = delivery_response.json()
        reviews = delivery_data.get("reviews", [])
        review_ids = [r.get("review_id") for r in reviews]
        assert review_id not in review_ids, "Deleted review should not appear in list"
        print("✓ Deleted review no longer in list")


class TestOwnerGating:
    """Tests for owner-gating: only creator/author can delete"""
    
    def test_storyboard_delete_requires_creator(self, api_client):
        """Only the creator can delete a storyboard - test with different user"""
        # Create a second test user session
        import subprocess
        result = subprocess.run([
            "mongosh", "--quiet", "--eval", """
            use('test_database');
            var userId = 'test-user-other-' + Date.now();
            var sessionToken = 'test_session_other_' + Date.now();
            db.users.insertOne({
              user_id: userId,
              email: 'other.user.' + Date.now() + '@example.com',
              name: 'Other User',
              picture: 'https://via.placeholder.com/150',
              tier: 'starter',
              credits_remaining: 2,
              created_at: new Date()
            });
            db.user_sessions.insertOne({
              user_id: userId,
              session_token: sessionToken,
              expires_at: new Date(Date.now() + 7*24*60*60*1000),
              created_at: new Date()
            });
            // Add to agency
            var member = db.agency_members.findOne({user_id: 'test-user-agency-1775713349835'});
            if (member) {
              db.agency_members.insertOne({
                agency_id: member.agency_id,
                user_id: userId,
                email: 'other.user.' + Date.now() + '@example.com',
                name: 'Other User',
                role: 'admin',
                joined_at: new Date()
              });
            }
            print(sessionToken);
            """
        ], capture_output=True, text=True)
        
        other_session = result.stdout.strip().split('\n')[-1]
        if not other_session.startswith('test_session_other_'):
            pytest.skip("Could not create second test user")
        
        print(f"✓ Created other user session: {other_session}")
        
        # First user creates a storyboard
        gen_response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/generate")
        if gen_response.status_code != 200:
            pytest.skip("Could not generate storyboard for testing")
        
        sb_data = gen_response.json()
        sb_id = sb_data.get("storyboard_id")
        print(f"✓ User 1 created storyboard {sb_id}")
        
        # Second user tries to delete - should fail with 403
        other_client = requests.Session()
        other_client.headers.update({
            "Content-Type": "application/json",
            "Authorization": f"Bearer {other_session}"
        })
        other_client.cookies.set("session_token", other_session)
        
        del_response = other_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}")
        assert del_response.status_code == 403
        data = del_response.json()
        assert "creator" in data.get("detail", "").lower() or "only" in data.get("detail", "").lower()
        print("✓ Non-creator cannot delete storyboard (returns 403)")
        
        # Cleanup: original user deletes
        api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboards/{sb_id}")
    
    def test_script_delete_requires_creator(self, api_client):
        """Only the creator can delete a script"""
        # Create a second test user session
        import subprocess
        result = subprocess.run([
            "mongosh", "--quiet", "--eval", """
            use('test_database');
            var userId = 'test-user-other2-' + Date.now();
            var sessionToken = 'test_session_other2_' + Date.now();
            db.users.insertOne({
              user_id: userId,
              email: 'other2.user.' + Date.now() + '@example.com',
              name: 'Other User 2',
              picture: 'https://via.placeholder.com/150',
              tier: 'starter',
              credits_remaining: 2,
              created_at: new Date()
            });
            db.user_sessions.insertOne({
              user_id: userId,
              session_token: sessionToken,
              expires_at: new Date(Date.now() + 7*24*60*60*1000),
              created_at: new Date()
            });
            // Add to agency
            var member = db.agency_members.findOne({user_id: 'test-user-agency-1775713349835'});
            if (member) {
              db.agency_members.insertOne({
                agency_id: member.agency_id,
                user_id: userId,
                email: 'other2.user.' + Date.now() + '@example.com',
                name: 'Other User 2',
                role: 'admin',
                joined_at: new Date()
              });
            }
            print(sessionToken);
            """
        ], capture_output=True, text=True)
        
        other_session = result.stdout.strip().split('\n')[-1]
        if not other_session.startswith('test_session_other2_'):
            pytest.skip("Could not create second test user")
        
        print(f"✓ Created other user session: {other_session}")
        
        # First user creates a script
        gen_response = api_client.post(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/script/generate")
        if gen_response.status_code != 200:
            pytest.skip("Could not generate script for testing")
        
        script_data = gen_response.json()
        script_id = script_data.get("script_id")
        print(f"✓ User 1 created script {script_id}")
        
        # Second user tries to delete - should fail with 403
        other_client = requests.Session()
        other_client.headers.update({
            "Content-Type": "application/json",
            "Authorization": f"Bearer {other_session}"
        })
        other_client.cookies.set("session_token", other_session)
        
        del_response = other_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_id}")
        assert del_response.status_code == 403
        data = del_response.json()
        assert "creator" in data.get("detail", "").lower() or "only" in data.get("detail", "").lower()
        print("✓ Non-creator cannot delete script (returns 403)")
        
        # Cleanup: original user deletes
        api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/scripts/{script_id}")
    
    def test_review_delete_requires_author(self, api_client):
        """Only the author can delete a delivery review"""
        # Create a second test user session
        import subprocess
        result = subprocess.run([
            "mongosh", "--quiet", "--eval", """
            use('test_database');
            var userId = 'test-user-other3-' + Date.now();
            var sessionToken = 'test_session_other3_' + Date.now();
            db.users.insertOne({
              user_id: userId,
              email: 'other3.user.' + Date.now() + '@example.com',
              name: 'Other User 3',
              picture: 'https://via.placeholder.com/150',
              tier: 'starter',
              credits_remaining: 2,
              created_at: new Date()
            });
            db.user_sessions.insertOne({
              user_id: userId,
              session_token: sessionToken,
              expires_at: new Date(Date.now() + 7*24*60*60*1000),
              created_at: new Date()
            });
            // Add to agency
            var member = db.agency_members.findOne({user_id: 'test-user-agency-1775713349835'});
            if (member) {
              db.agency_members.insertOne({
                agency_id: member.agency_id,
                user_id: userId,
                email: 'other3.user.' + Date.now() + '@example.com',
                name: 'Other User 3',
                role: 'admin',
                joined_at: new Date()
              });
            }
            print(sessionToken);
            """
        ], capture_output=True, text=True)
        
        other_session = result.stdout.strip().split('\n')[-1]
        if not other_session.startswith('test_session_other3_'):
            pytest.skip("Could not create second test user")
        
        print(f"✓ Created other user session: {other_session}")
        
        # First user creates a review
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery/review",
            json={"text": "Test review for owner check", "timestamp": 10.0, "type": "comment"}
        )
        if create_response.status_code != 200:
            pytest.skip("Could not create delivery review for testing")
        
        review_data = create_response.json()
        review_id = review_data.get("review_id")
        print(f"✓ User 1 created review {review_id}")
        
        # Second user tries to delete - should fail with 403
        other_client = requests.Session()
        other_client.headers.update({
            "Content-Type": "application/json",
            "Authorization": f"Bearer {other_session}"
        })
        other_client.cookies.set("session_token", other_session)
        
        del_response = other_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery/reviews/{review_id}")
        assert del_response.status_code == 403
        data = del_response.json()
        assert "author" in data.get("detail", "").lower() or "only" in data.get("detail", "").lower()
        print("✓ Non-author cannot delete review (returns 403)")
        
        # Cleanup: original user deletes
        api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/delivery/reviews/{review_id}")


class TestRegressionExistingDeletes:
    """Regression tests: Ensure existing delete functionality still works"""
    
    def test_character_delete_still_works(self, api_client):
        """Character delete should still work"""
        # Create a character
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters",
            json={"image_url": "/api/uploads/test.png", "notes": "Test character for regression"}
        )
        if create_response.status_code != 200:
            pytest.skip("Could not create character for testing")
        
        char_data = create_response.json()
        char_id = char_data.get("character_id")
        print(f"✓ Created character {char_id}")
        
        # Delete it
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/characters/{char_id}")
        assert del_response.status_code == 200
        assert del_response.json().get("deleted") == True
        print("✓ Character delete still works")
    
    def test_comment_delete_still_works(self, api_client):
        """Comment delete should still work"""
        # Create a comment
        create_response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments",
            json={"stage": "brief", "text": "Test comment for regression"}
        )
        if create_response.status_code != 200:
            pytest.skip("Could not create comment for testing")
        
        comment_data = create_response.json()
        comment_id = comment_data.get("comment_id")
        print(f"✓ Created comment {comment_id}")
        
        # Delete it
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/comments/{comment_id}")
        assert del_response.status_code == 200
        assert del_response.json().get("deleted") == True
        print("✓ Comment delete still works")
    
    def test_storyboard_reference_delete_still_works(self, api_client):
        """Storyboard reference delete should still work"""
        # Upload a reference image
        import io
        # Create a simple test image
        files = {
            'file': ('test_ref.png', io.BytesIO(b'\x89PNG\r\n\x1a\n' + b'\x00' * 100), 'image/png')
        }
        data = {'scene_number': '99', 'description': 'Test reference for regression'}
        
        # Remove Content-Type header for multipart
        headers = {"Authorization": f"Bearer {SESSION_TOKEN}"}
        
        upload_response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/upload-scene",
            files=files,
            data=data,
            headers=headers,
            cookies={"session_token": SESSION_TOKEN}
        )
        
        if upload_response.status_code != 200:
            pytest.skip("Could not upload storyboard reference for testing")
        
        ref_data = upload_response.json()
        ref_id = ref_data.get("ref_id")
        print(f"✓ Created storyboard reference {ref_id}")
        
        # Delete it
        del_response = api_client.delete(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/storyboard/references/{ref_id}")
        assert del_response.status_code == 200
        assert del_response.json().get("deleted") == True
        print("✓ Storyboard reference delete still works")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
