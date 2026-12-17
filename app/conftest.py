import os
import sys
import threading

import pytest

sys.path.insert(0, os.path.dirname(__file__))

from app import create_app  # noqa: E402


@pytest.fixture
def client():
    app = create_app()
    app.testing = True
    return app.test_client()


@pytest.fixture(scope="session")
def browser_type_launch_args(browser_type_launch_args):
    return {**browser_type_launch_args, "channel": "msedge"}


@pytest.fixture
def live_server_url():
    from werkzeug.serving import make_server

    app = create_app()
    app.testing = True

    server = make_server("127.0.0.1", 0, app)
    port = server.server_port
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    yield f"http://127.0.0.1:{port}"

    server.shutdown()
    thread.join(timeout=2)
