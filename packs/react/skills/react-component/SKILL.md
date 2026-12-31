---

name: react-component
description: Creates or extends a React component that follows the project's own conventions, with its states, accessibility and tests covered. Use when asked to "create a component", "build this UI", "add a form, modal or table", or to turn a design into React.
argument-hint: "<component name and purpose>"
kind: implementation
---

# Build a React component

## 1. Learn the project's conventions

1. Read `package.json` for the React version, framework, styling, component library, form and test libraries. Use what is there. Don't add a dependency without asking.
2. Search for a component that already does this, or most of it. Extending one is better than adding a near copy.
3. Open two similar components and note: file location and naming, default or named export, how props are typed, how styles are written, where tests and stories live.
4. If the framework has server components, decide which kind this one is. Make it a client component only if it needs state, effects, event handlers or browser APIs.

## 2. Settle the interface

List before writing:

- **Props:** the smallest set that works. Prefer `children` or composition to many boolean flags.
- **State:** what it owns, and what the parent controls
- **Visual states:** default, loading, empty, error, disabled, very long content
- **Interaction:** what happens on click, on each key, and on touch

If something that matters is missing from the request, such as what an error looks like, follow the nearest similar component and mention it at the end.

## 3. Build it

- Calculate values during render. Use an effect only to synchronise with something outside React, and clean it up.
- Handle user actions in event handlers, not in effects.
- Give list items a stable `key` from the data.
- Keep data fetching where the project keeps it, not in a presentational component.
- Reuse design tokens, theme values and translation helpers. Don't hard-code colours or user-visible text if the project doesn't.
- Don't add memoisation without a reason you can name.

## 4. Make it accessible

- Use the native element first: `button`, `a`, `label`, `input`, `dialog`.
- Give every control a visible label or an accessible name.
- Check that everything works with the keyboard and that focus is visible.
- For dialogs, menus, tabs and comboboxes, use the project's component library. If there is none, follow the matching pattern in the ARIA Authoring Practices Guide.
- Announce errors and results that appear without a page change.

In React Native, set `accessibilityRole` and `accessibilityLabel` instead.

## 5. Test it

Use the project's test library and style. Cover:

1. What it shows for normal props
2. Each interaction, through what the user does and sees rather than internal state
3. Loading, empty and error states, if it has them

Find elements by role and label where the library supports it. If the project has Storybook, add a story for each visual state. If it has no component tests, don't add a test framework; say so in the summary.

## 6. Run the project's checks

1. Find the type check, lint, test and build commands in `package.json` or the CI configuration.
2. Run them for the changed package and fix every failure this change caused. Repeat until they pass.
3. If a check already failed before your change, show that and leave it alone.

Report the files you added, the props, any assumption you made, and the check results. Say clearly if you haven't seen the component in a browser.
