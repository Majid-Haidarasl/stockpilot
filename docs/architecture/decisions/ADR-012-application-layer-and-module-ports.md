# ADR-012 — Application layer and cross-module ports

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

The first implementation had business flows inside HTTP routes and the sales
order cycle imported inventory **adapters** (`SqlInventoryCommands`,
`InventoryRepository`). Import Linter allowed this with an explicit whitelist,
which contradicted spec §5 (modules talk only through public contracts).

## Decision

- Use cases live in `modules/<m>/application/` and depend only on their own
  domain, their own ports (Protocols) and other modules' `public` contracts:
  - `sales.application.order_cycle.OrderCycle` (reserve/confirm/cancel/ship/expire)
    with `OrderRepositoryPort`, `EventPublisherPort` and
    `inventory.public.InventoryCommands`;
  - `inventory.application.stock_movements.StockMovements` (receipt/adjust);
  - `access.application.membership_policy` (self-role-change, last-admin rules).
- `inventory.public.InventoryCommands` gained `reservation_id_for_order`, so
  sales no longer needs the inventory repository.
- Each module may expose a `wiring` module with factories that return its
  public contracts (e.g. `inventory.wiring.sql_inventory_commands`). Only
  adapters/composition code may import `wiring`; application code may not.
- Import Linter: the independence contract ignores only
  `* -> <module>.public` and `*.adapters.* -> <module>.wiring`. An
  architecture test fails if any other whitelist entry is added.
- SQL adapters (`sales.adapters.outbound.order_cycle.OrderCycleService`) only
  wire the application service to repositories on one connection, keeping the
  single-transaction guarantee from ADR-002.

## Consequences

- The order cycle and stock rules are tested with in-memory fakes
  (`backend/tests/application`) in milliseconds, in addition to the existing
  PostgreSQL integration tests.
- Simple read-only list endpoints still call repositories directly from
  routes; this is accepted as a thin query path (CQRS-lite).
