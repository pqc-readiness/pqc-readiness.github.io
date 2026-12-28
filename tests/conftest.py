from __future__ import annotations

import copy
import socket
from datetime import date
from pathlib import Path

import pytest
import yaml

import catalog_lib as lib

FIXTURE = Path(__file__).parent / "fixtures" / "valid-service.yaml"
TODAY = date(2026, 6, 1)


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Fail loudly if any test tries to reach a real host."""

    def refuse(*_args, **_kwargs):
        raise AssertionError("tests must not use the network")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket, "getaddrinfo", refuse)


@pytest.fixture(scope="session")
def schema():
    return lib.load_schema()


@pytest.fixture
def record():
    return copy.deepcopy(lib.parse_record(FIXTURE.read_text(encoding="utf-8")))


@pytest.fixture
def check(tmp_path, schema):
    """Write records to the azure folder of a temporary catalog and return the validation messages."""

    def run(*records, names=None):
        names = names or [f"{r['service']['id']}.yaml" for r in records]
        folder = tmp_path / "azure"
        folder.mkdir(exist_ok=True)
        for name, item in zip(names, records, strict=True):
            (folder / name).write_text(yaml.safe_dump(item, sort_keys=False), encoding="utf-8")
        return [str(issue).removeprefix("azure/") for issue in lib.load_and_validate(tmp_path, schema, TODAY).issues]

    return run
