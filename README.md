# Aneurysm Research Dashboard

Public research dashboard for recorded TOF-MRA aneurysm detection results.
It is a research prototype, not a clinically validated diagnostic tool.

## Deploy on Render

This repository includes a Render Blueprint (`render.yaml`). In Render, create
a new Blueprint and select this repository. Render installs the dashboard
dependencies, starts the FastAPI service, and checks `/api/health`.

The app serves the committed React build from `webapp/static/app` and reads
the frozen result tables and scan data committed in this repository. It does
not run model inference on uploaded scans.

## Local run

```bash
pip install -r requirements-deploy.txt
uvicorn webapp.main:app --host 127.0.0.1 --port 8000
```

Because this deployment is public, anyone with the URL can access the site.
