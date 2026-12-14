# WoodMeter — Wood Measurement & Billing Management System

A full-stack Wood Measurement & Billing web application for timber merchants and wood traders, built with Node.js, SQLite (`node:sqlite`), and a responsive modular frontend.

## Features

- **Dashboard**: Real-time totals for Wood Records, Round Wood Pieces, Rectangular Wood Pieces, Total Volume (CFT), Total Sales Amount, Total Customers, Recent Measurements, Recent Bills, and Quick Action shortcuts.
- **Round Wood (गोल लकड़ी) & Rectangular Wood (चौरस लकड़ी)**:
  - Round Wood calculates Diameter internally (`Ghera ÷ 3.14159265`) and CFT via `(Ghera² × Length) ÷ (4 × 3.14159265 × 1728)`.
  - Rectangular Wood calculates CFT via `(Length × Width × Height) ÷ 1728`.
  - Conditional display hides irrelevant dimensions (no zero placeholders for Round Wood height/width).
- **Multi-Row Measurement & Live Billing Workspace**: Unlimited mixed Round + Rectangular entries in one session, inline quantity/rate editing, row edit/duplicate/delete, live CFT & INR totals, discount, advance payment, and remaining balance.
- **Customers**: Full CRUD directory with quick customer selection on bills and balance tracking.
- **Bills & Invoices**: Printable A4 invoice, PDF download (`/api/bills/:id/pdf`), WhatsApp bill sharing, editing, and deletion.
- **Measurement History**: Search by customer name or mobile number, filter by date and wood type, and edit/delete records with automatic bill recalculation.
- **Reports & Analytics**: Daily, weekly, monthly, and customer-wise sales reports with Excel (`.xlsx`) and PDF (`.pdf`) export.
- **Settings**: Customizable business profile, bill number prefix, and default Round/Rectangular CFT rates.

## Requirements

- Node.js `>= 22.5.0` (built-in `node:sqlite` and `node:zlib` — zero external npm packages required)

## Running the Application

```bash
npm start
```

By default, the server listens on `http://127.0.0.1:3456` and stores persistent data in `data/woodmeter.db`.

You can override the port or database path:

```bash
PORT=4000 WOODMETER_DB=./data/custom.db node src/server.js
```

## Running Tests

```bash
npm test
```
