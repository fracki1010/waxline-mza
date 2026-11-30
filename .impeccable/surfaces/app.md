---
version: 1
slug: "app"
primary_target: "app"
related_targets: []
---

# Surface brief: Waxline app (operate)

Scope: the whole staff app after sign-in (home, agenda, services, products, customers, sales, queue). Visitor mode: Operate. The owner management view is out of scope.

Audience: car-wash counter staff on a phone, one-handed, between customers, sometimes offline.
Job: see today's next appointment at a glance; create or change an appointment or sale in seconds.
Constraints: Spanish copy; 375px wide; 44px targets; 16px inputs; red only for blocking errors; one filled primary per screen.

## Direction contract

THESIS: Every customer is a numbered work order on a carbon-copy form. The counter shows today's orders as stubs to work through, and the eye never has to hunt for the next one. The category default it refuses is the flat list of identical cards with a blue button on every row.

OWN-WORLD: Warm paper (#fbf8f1) with ink (#1d1b17) text. Carbon-blue (#2446a8) is the single filled action. Order stubs are bordered boxes holding a monospace-style order number. Hairlines (#d9d0bb) divide rows; a dashed perforation (#cfc6b2) splits summary figures. The current order is a tinted band (#ece4cf) with an inverted number. Red (#b42318) only for blocked actions. Tabular numerals everywhere a time or count sits in a column.

STORY: The staff member sees "Citas hoy" and "Por atender" on a ticket stub, then reads the order list top to bottom. The current order is marked, so they know what to finish. They tap "Nueva cita", the only filled control, to add a new order.

FIRST VIEWPORT: Top: a small date line and a title "Hoy". Below: a two-cell summary stub with a dashed perforation between "Citas hoy" and "Por atender" (figures at 28px). Then a "Órdenes del día" label and the order rows, each with a stub number at left (72px column), time with the state in small text, title at 17px, detail in slate. The first row is the current order, in the tinted band. The single filled "Nueva cita" button sits at the bottom edge, full width, pill-shaped, 44px high.

FORM: Direction-round card "Orden de trabajo" (assigned by the roll; seed:da26c4be9cfccd07; list position 3 of the grounded list, built as assigned). Raised lines: current-order weight and rule from the timetable card; hairline grid stacking from the dense mosaic card; header naming first and last visible order from the lexicon card.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Unresolved

- The navigation shell (home rows, back links) keeps its current behaviour; only its look changes.
- Sketch of the first viewport is a thumbnail: the responsive page, the content below the fold and the empty/loading/error states must still be built.
