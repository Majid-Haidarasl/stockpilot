"""Composition helpers other modules may use to obtain inventory adapters.

Only ``public`` (contracts) and ``wiring`` (factories returning those contracts)
may be imported from outside the inventory module. Application layers must use
``public`` only; adapters and the composition root may use ``wiring``.
"""

from __future__ import annotations

from sqlalchemy.engine import Connection

from stockpilot.modules.inventory.adapters.outbound.commands import SqlInventoryCommands
from stockpilot.modules.inventory.public import InventoryCommands

__all__ = ["sql_inventory_commands"]


def sql_inventory_commands(conn: Connection) -> InventoryCommands:
    """SQL-backed InventoryCommands staging work on the caller's connection."""
    return SqlInventoryCommands(conn)
