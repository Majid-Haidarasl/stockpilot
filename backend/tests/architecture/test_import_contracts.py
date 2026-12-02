"""Architecture smoke checks complementing Import Linter.

Import Linter contracts in pyproject.toml fail CI if domain imports sqlalchemy/fastapi
or application imports outbound adapters. This test documents that expectation.
"""

from __future__ import annotations

from pathlib import Path

import pytest

DOMAIN_ROOT = (
    Path(__file__).resolve().parents[2] / "src" / "stockpilot" / "modules" / "sales" / "domain"
)


def test_money_domain_file_has_no_sqlalchemy_import() -> None:
    source = (DOMAIN_ROOT / "money.py").read_text(encoding="utf-8")
    assert "sqlalchemy" not in source
    assert "fastapi" not in source


@pytest.mark.parametrize(
    "forbidden",
    ["from sqlalchemy", "import sqlalchemy", "from fastapi", "import fastapi"],
)
def test_domain_tree_avoids_forbidden_imports(forbidden: str) -> None:
    for path in DOMAIN_ROOT.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert forbidden not in text, f"{path} contains forbidden import pattern: {forbidden}"


def test_cross_module_ignores_only_allow_public_or_wiring() -> None:
    """No module may whitelist imports of another module's internals (spec §5)."""
    import tomllib

    pyproject = Path(__file__).resolve().parents[2] / "pyproject.toml"
    data = tomllib.loads(pyproject.read_text(encoding="utf-8"))
    contracts = data["tool"]["importlinter"]["contracts"]
    independence = next(c for c in contracts if c["type"] == "independence")
    for rule in independence.get("ignore_imports", []):
        _importer, imported = (part.strip() for part in rule.split("->"))
        assert imported.endswith((".public", ".wiring")), rule


def test_sales_never_imports_inventory_adapters() -> None:
    sales = Path(__file__).resolve().parents[2] / "src" / "stockpilot" / "modules" / "sales"
    for path in sales.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert "stockpilot.modules.inventory.adapters" not in text, path
        assert "stockpilot.modules.inventory.domain" not in text, path
