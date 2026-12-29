"""Links on the site open GitHub issue forms and fill in fields by id, so the two must agree."""

import re

import yaml
from catalog_lib import PROVIDERS, ROOT

FORMS = ROOT / ".github" / "ISSUE_TEMPLATE"


def fields(name):
    form = yaml.safe_load((FORMS / name).read_text(encoding="utf-8"))
    return {item["id"]: item for item in form["body"] if "id" in item}


def test_every_form_the_site_links_to_exists_and_takes_a_record():
    code = (ROOT / "dashboard" / "src" / "repository.ts").read_text(encoding="utf-8")
    linked = set(re.findall(r"[\w-]+\.yml", code))
    assert linked == {"correction.yml", "review.yml", "new-service.yml"}
    for name in linked - {"new-service.yml"}:
        assert fields(name)["record"]["type"] == "input"


def test_a_review_needs_a_person_consent_and_affiliation():
    form = fields("review.yml")
    assert all(option["required"] for key in ("checked", "public") for option in form[key]["attributes"]["options"])
    assert all(form[key]["validations"]["required"] for key in ("record", "date_read", "result", "details", "affiliation", "credit"))
    # Unquoted, YAML would read these as true and false.
    assert form["credit"]["attributes"]["options"] == ["Yes", "No"]


def test_new_service_form_lists_every_provider():
    options = fields("new-service.yml")["provider"]["attributes"]["options"]
    assert options == [*sorted(PROVIDERS.values(), key=str.lower), "Another provider"]
