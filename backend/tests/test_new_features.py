"""
Test suite for new features:
- PM Assistant chat (AI-powered context-aware chat)
- Approval Reminders (overdue/attention indicators)
- Revenue Analytics (dashboard with revenue, pipeline, templates)
- Auth routes refactor regression
- Payment routes refactor regression
"""
import pytest
import requests
import os
import time

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
SESSION_TOKEN = "test_session_agency_1775713349835"
PROJECT_ID = "proj_efd172f2996d"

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


# ============ PM ASSISTANT CHAT TESTS ============

class TestPMAssistantChat:
    """Tests for POST /api/agency/projects/{id}/pm/chat"""
    
    def test_pm_chat_returns_200(self, api_client):
        """PM chat endpoint returns 200 for valid request"""
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/pm/chat",
            json={"message": "What is the project status?", "history": []}
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        print("PASS: PM chat returns 200")
    
    def test_pm_chat_returns_reply(self, api_client):
        """PM chat returns a reply field in response"""
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/pm/chat",
            json={"message": "What should we focus on next?", "history": []}
        )
        assert response.status_code == 200
        data = response.json()
        assert "reply" in data, "Response should contain 'reply' field"
        assert isinstance(data["reply"], str), "Reply should be a string"
        assert len(data["reply"]) > 0, "Reply should not be empty"
        print(f"PASS: PM chat returns reply: {data['reply'][:100]}...")
    
    def test_pm_chat_returns_project_id(self, api_client):
        """PM chat returns project_id in response"""
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/pm/chat",
            json={"message": "Any bottlenecks?", "history": []}
        )
        assert response.status_code == 200
        data = response.json()
        assert data.get("project_id") == PROJECT_ID, "Response should contain correct project_id"
        print("PASS: PM chat returns correct project_id")
    
    def test_pm_chat_with_history(self, api_client):
        """PM chat accepts conversation history"""
        history = [
            {"role": "user", "text": "What is the project status?"},
            {"role": "assistant", "text": "The project is in the script stage."}
        ]
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/pm/chat",
            json={"message": "What about the character?", "history": history}
        )
        assert response.status_code == 200
        data = response.json()
        assert "reply" in data
        print("PASS: PM chat accepts conversation history")
    
    def test_pm_chat_unauthenticated(self):
        """PM chat returns 401 for unauthenticated request"""
        response = requests.post(
            f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/pm/chat",
            json={"message": "Test", "history": []}
        )
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("PASS: PM chat returns 401 for unauthenticated request")
    
    def test_pm_chat_nonexistent_project(self, api_client):
        """PM chat returns 404 for non-existent project"""
        response = api_client.post(
            f"{BASE_URL}/api/agency/projects/nonexistent_project/pm/chat",
            json={"message": "Test", "history": []}
        )
        assert response.status_code == 404, f"Expected 404, got {response.status_code}"
        print("PASS: PM chat returns 404 for non-existent project")


# ============ APPROVAL REMINDERS TESTS ============

class TestApprovalReminders:
    """Tests for GET /api/agency/projects/{id}/reminders"""
    
    def test_reminders_returns_200(self, api_client):
        """Reminders endpoint returns 200"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/reminders")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        print("PASS: Reminders endpoint returns 200")
    
    def test_reminders_returns_array(self, api_client):
        """Reminders returns reminders array"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/reminders")
        assert response.status_code == 200
        data = response.json()
        assert "reminders" in data, "Response should contain 'reminders' field"
        assert isinstance(data["reminders"], list), "Reminders should be a list"
        print(f"PASS: Reminders returns array with {len(data['reminders'])} items")
    
    def test_reminders_returns_project_id(self, api_client):
        """Reminders returns project_id"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/reminders")
        assert response.status_code == 200
        data = response.json()
        assert data.get("project_id") == PROJECT_ID
        print("PASS: Reminders returns correct project_id")
    
    def test_reminders_structure(self, api_client):
        """Reminders have correct structure (stage, urgency, has_content, etc.)"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/reminders")
        assert response.status_code == 200
        data = response.json()
        for reminder in data.get("reminders", []):
            assert "stage" in reminder, "Reminder should have 'stage'"
            assert "urgency" in reminder, "Reminder should have 'urgency'"
            assert reminder["urgency"] in ["normal", "attention", "overdue"], f"Invalid urgency: {reminder['urgency']}"
            assert "has_content" in reminder, "Reminder should have 'has_content'"
            assert "has_locked" in reminder, "Reminder should have 'has_locked'"
            assert "hours_waiting" in reminder, "Reminder should have 'hours_waiting'"
            assert "message" in reminder, "Reminder should have 'message'"
            print(f"  - {reminder['stage']}: {reminder['urgency']} ({reminder['hours_waiting']}h)")
        print("PASS: Reminders have correct structure")
    
    def test_reminders_unauthenticated(self):
        """Reminders returns 401 for unauthenticated request"""
        response = requests.get(f"{BASE_URL}/api/agency/projects/{PROJECT_ID}/reminders")
        assert response.status_code == 401
        print("PASS: Reminders returns 401 for unauthenticated request")
    
    def test_reminders_nonexistent_project(self, api_client):
        """Reminders returns 404 for non-existent project"""
        response = api_client.get(f"{BASE_URL}/api/agency/projects/nonexistent_project/reminders")
        assert response.status_code == 404
        print("PASS: Reminders returns 404 for non-existent project")


# ============ REVENUE ANALYTICS TESTS ============

class TestRevenueAnalytics:
    """Tests for GET /api/agency/analytics/revenue"""
    
    def test_revenue_returns_200(self, api_client):
        """Revenue analytics returns 200"""
        response = api_client.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        print("PASS: Revenue analytics returns 200")
    
    def test_revenue_returns_total_revenue(self, api_client):
        """Revenue analytics returns total_revenue"""
        response = api_client.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 200
        data = response.json()
        assert "total_revenue" in data, "Response should contain 'total_revenue'"
        assert isinstance(data["total_revenue"], (int, float)), "total_revenue should be numeric"
        print(f"PASS: Revenue analytics returns total_revenue: {data['total_revenue']}")
    
    def test_revenue_returns_templates(self, api_client):
        """Revenue analytics returns templates array"""
        response = api_client.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 200
        data = response.json()
        assert "templates" in data, "Response should contain 'templates'"
        assert isinstance(data["templates"], list), "templates should be a list"
        print(f"PASS: Revenue analytics returns templates: {len(data['templates'])} items")
    
    def test_revenue_returns_projects_count(self, api_client):
        """Revenue analytics returns projects_count"""
        response = api_client.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 200
        data = response.json()
        assert "projects_count" in data, "Response should contain 'projects_count'"
        assert isinstance(data["projects_count"], int), "projects_count should be integer"
        print(f"PASS: Revenue analytics returns projects_count: {data['projects_count']}")
    
    def test_revenue_returns_stage_distribution(self, api_client):
        """Revenue analytics returns stage_distribution"""
        response = api_client.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 200
        data = response.json()
        assert "stage_distribution" in data, "Response should contain 'stage_distribution'"
        assert isinstance(data["stage_distribution"], dict), "stage_distribution should be a dict"
        print(f"PASS: Revenue analytics returns stage_distribution: {data['stage_distribution']}")
    
    def test_revenue_returns_monthly_projects(self, api_client):
        """Revenue analytics returns monthly_projects"""
        response = api_client.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 200
        data = response.json()
        assert "monthly_projects" in data, "Response should contain 'monthly_projects'"
        assert isinstance(data["monthly_projects"], dict), "monthly_projects should be a dict"
        print(f"PASS: Revenue analytics returns monthly_projects: {data['monthly_projects']}")
    
    def test_revenue_returns_commission_rate(self, api_client):
        """Revenue analytics returns commission_rate"""
        response = api_client.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 200
        data = response.json()
        assert "commission_rate" in data, "Response should contain 'commission_rate'"
        assert isinstance(data["commission_rate"], (int, float)), "commission_rate should be numeric"
        assert 0 <= data["commission_rate"] <= 1, "commission_rate should be between 0 and 1"
        print(f"PASS: Revenue analytics returns commission_rate: {data['commission_rate']}")
    
    def test_revenue_unauthenticated(self):
        """Revenue analytics returns 401 for unauthenticated request"""
        response = requests.get(f"{BASE_URL}/api/agency/analytics/revenue")
        assert response.status_code == 401
        print("PASS: Revenue analytics returns 401 for unauthenticated request")


# ============ AUTH ROUTES REGRESSION TESTS ============

class TestAuthRoutesRegression:
    """Regression tests for refactored auth routes"""
    
    def test_auth_me_returns_user(self, api_client):
        """GET /api/auth/me returns user data"""
        response = api_client.get(f"{BASE_URL}/api/auth/me")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert "user_id" in data, "Response should contain 'user_id'"
        assert "email" in data, "Response should contain 'email'"
        print(f"PASS: /api/auth/me returns user: {data.get('email')}")
    
    def test_auth_me_unauthenticated(self):
        """GET /api/auth/me returns 401 for unauthenticated request"""
        response = requests.get(f"{BASE_URL}/api/auth/me")
        assert response.status_code == 401
        print("PASS: /api/auth/me returns 401 for unauthenticated request")
    
    def test_auth_session_endpoint_exists(self):
        """POST /api/auth/session endpoint exists"""
        # We can't test with a real session_id, but we can verify the endpoint exists
        response = requests.post(
            f"{BASE_URL}/api/auth/session",
            json={"session_id": "invalid_session_id"}
        )
        # Should return 401 (invalid session) not 404 (endpoint not found)
        assert response.status_code in [401, 422], f"Expected 401 or 422, got {response.status_code}"
        print("PASS: /api/auth/session endpoint exists")
    
    def test_auth_logout_endpoint_exists(self, api_client):
        """POST /api/auth/logout endpoint exists"""
        # Don't actually logout, just verify endpoint exists
        response = requests.post(f"{BASE_URL}/api/auth/logout")
        # Should return 200 even without auth (just clears cookie)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        print("PASS: /api/auth/logout endpoint exists")


# ============ PAYMENT ROUTES REGRESSION TESTS ============

class TestPaymentRoutesRegression:
    """Regression tests for refactored payment routes"""
    
    def test_pricing_returns_packages(self):
        """GET /api/pricing returns pricing packages"""
        response = requests.get(f"{BASE_URL}/api/pricing")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert isinstance(data, dict), "Pricing should be a dict"
        assert len(data) > 0, "Pricing should have packages"
        # Check for expected package structure
        for pkg_id, pkg in data.items():
            assert "name" in pkg, f"Package {pkg_id} should have 'name'"
            assert "price" in pkg, f"Package {pkg_id} should have 'price'"
            assert "credits" in pkg, f"Package {pkg_id} should have 'credits'"
        print(f"PASS: /api/pricing returns {len(data)} packages")
    
    def test_checkout_requires_auth(self):
        """POST /api/checkout requires authentication"""
        response = requests.post(
            f"{BASE_URL}/api/checkout",
            json={"package_id": "starter"}
        )
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("PASS: /api/checkout requires authentication")
    
    def test_verify_payment_requires_auth(self):
        """POST /api/verify-payment requires authentication"""
        response = requests.post(
            f"{BASE_URL}/api/verify-payment",
            json={
                "razorpay_order_id": "test",
                "razorpay_payment_id": "test",
                "razorpay_signature": "test"
            }
        )
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("PASS: /api/verify-payment requires authentication")


# ============ HEALTH CHECK ============

class TestHealthCheck:
    """Basic health check tests"""
    
    def test_api_health(self):
        """API health endpoint returns 200"""
        response = requests.get(f"{BASE_URL}/api/health")
        assert response.status_code == 200
        print("PASS: API health check returns 200")
    
    def test_api_root(self):
        """API root endpoint returns 200"""
        response = requests.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        print("PASS: API root returns 200")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
