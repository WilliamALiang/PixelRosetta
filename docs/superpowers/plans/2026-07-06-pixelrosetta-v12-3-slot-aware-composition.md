# PixelRosetta v12.3 Slot-Aware Composition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make component binding explain and render named Vue slots when adapter slot contracts and semantic regions make that safe.

**Architecture:** Add a slot assignment helper near existing binding slot logic. The binding report records slot decisions, and Vue rendering emits named `<template #slot>` blocks only for component bindings that advertise those slots.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing `src/codegen/binding/slots.js`, `src/codegen/binding/engine.js`, and `src/codegen/vue.js`.

## Global Constraints

- Do not invent slots not declared by the adapter.
- Preserve fallback rendering when confidence is low.
- Escape all generated slot content.

---

### Task 1: Slot Decision Helper

**Files:**
- Modify: `src/codegen/binding/slots.js`
- Modify: `tests/component-binding.test.js`

**Interfaces:**
- Produces: `assignNamedSlots({ semanticNode, component, slotContracts }): object`

- [ ] Add tests for header, footer, actions, extra, and default slot assignment.
- [ ] Implement region-hint matching with confidence and diagnostics.
- [ ] Run `pnpm exec node --test tests/component-binding.test.js`.
- [ ] Commit with `git commit -m "feat: assign named component slots"`.

### Task 2: Vue Slot Rendering

**Files:**
- Modify: `src/codegen/binding/engine.js`
- Modify: `src/codegen/vue.js`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Extends: binding decisions with `binding.slotAssignments`
- Extends: Vue component rendering with named slots.

- [ ] Add tests for `<template #header>` and fallback default slot rendering.
- [ ] Pass slot assignments through binding decisions.
- [ ] Render named slot templates with escaped content.
- [ ] Run component binding and Vue tests.
- [ ] Commit with `git commit -m "feat: render vue named slots"`.

