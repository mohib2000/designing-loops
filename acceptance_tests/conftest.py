import os

import pytest


@pytest.fixture
def app_base_url():
    url = os.environ.get("APP_BASE_URL")
    if not url:
        pytest.skip("APP_BASE_URL not set")
    return url


@pytest.fixture(scope="session")
def browser_type_launch_args(browser_type_launch_args):
    return {**browser_type_launch_args, "channel": "msedge"}
