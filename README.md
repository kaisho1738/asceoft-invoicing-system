# Client Management App Test

This workspace contains a simple client management app:

- `server/` — Express backend with login, client list, and invoice endpoints
- `client/` — React + Vite frontend for login, adding client IDs, and managing invoices. Frontend can be edited and was just used for testing the backend

## Run locally

1. Start the backend:

```bash
cd server
npm install
node index.js
```

2. Start the frontend:

```bash
cd client
npm install
npm run dev
```

3. Open the local Vite URL shown in the terminal `http://localhost:5173`.

## Login credentials

- Username: `admin`
- Password: `password`

## Notes

- Add clients by entering a `customer_id` and pressing the `+` button. Has IDs 101, 102, 103 as examples.
- Click `Manage` to open the invoice view for that client within the same page
- Invoice data is shown with `invoice_id`, `invoice_date`, `due_date`, `total_amount`, and `status`
