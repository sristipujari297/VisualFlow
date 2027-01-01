# VisualFlow

  

**Control your digital world, naturally.**

  

An accessibility-focused platform that enables users to interact with digital content using head movements, hand gestures and voice commands — reducing dependence on traditional keyboard and mouse inputs.

  

![React](https://img.shields.io/badge/React-Frontend-61DAFB?logo=react&logoColor=white)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)

![Supabase](https://img.shields.io/badge/Supabase-Authentication-3ECF8E?logo=supabase&logoColor=white)

![Node.js](https://img.shields.io/badge/Node.js-Backend-339933?logo=nodedotjs&logoColor=white)

![Chrome](https://img.shields.io/badge/Chrome-Extension-4285F4?logo=googlechrome&logoColor=white)

  

![AWS](https://img.shields.io/badge/AWS-EC2-FF9900)

![Nginx](https://img.shields.io/badge/Nginx-Web_Server-009639?logo=nginx&logoColor=white)

  

[Live Demo](https://visualflow.cv/) · [GitHub Repository](https://github.com/sristipujari297/VisualFlow)

  

## Overview

  

VisualFlow brings alternative input methods together in a unified web application and Chrome extension. Users can calibrate their preferred controls, navigate documents, interact with media and browse supported websites without relying exclusively on a keyboard or mouse.

  

## Problem Statement

  

Traditional digital interfaces depend heavily on physical input devices. This can create barriers for people with limited mobility and users in situations where hands-free interaction is preferable. Existing alternative input solutions may also be limited to individual applications or require specialized hardware.

  

VisualFlow explores a more flexible approach using a standard webcam, microphone and browser.

  

## Key Features

  

| Feature | Description |

| --- | --- |

| Head tracking | Navigate content using calibrated head movements. |

| Hand gestures | Interact through camera-based gesture controls. |

| Voice commands | Perform supported actions through spoken instructions. |

| Personalized calibration | Configure alternative input methods before use. |

| Document viewer | View and navigate PDF and PowerPoint presentations. |

| Media controls | Interact with media through supported alternative inputs. |

| Browser extension | Extend controls to supported external websites. |

| Google authentication | Sign in securely and access a protected dashboard. |

| Text-to-speech | Listen to supported content through speech output. |

  

## How It Works

  

1. Sign in using a Google account.

2. Select the preferred input methods during setup.

3. Grant camera and microphone permissions as required.

4. Complete calibration for the selected controls.

5. Open a module from the dashboard or connect the Chrome extension.

6. Use supported movements, gestures or voice commands to interact with content.

  

### Head Movement Controls

  

The following table describes the intended head-control mapping. Actual availability depends on the active module and calibration settings.

  

| Movement | Action |

| --- | --- |

| Turn head right | Next page or slide |

| Turn head left | Previous page or slide |

| Look up | Scroll up |

| Look down | Scroll down |

| Tilt head right | Navigate forward in browser history |

| Tilt head left | Navigate backward in browser history |

  

Hand gesture mappings and supported voice commands depend on the active controller and module.

  

## Technology Stack

  

| Layer | Technologies |

| --- | --- |

| Frontend | React, TypeScript, Vite, React Router |

| Authentication and user profiles | Supabase, Google OAuth, PostgreSQL |

| Input and speech | Webcam and microphone APIs, browser speech recognition and synthesis |

| Backend | Node.js, Express, TypeScript |

| File processing | Multer, LibreOffice |

| Browser integration | Chrome Extensions API, Manifest V3 |

| Frontend hosting | AWS EC2, Ubuntu, Nginx |

| Backend hosting | AWS EC2, Ubuntu, Nginx, PM2 |



| Backend isolation | Bubblewrap on the configured Linux server |

  

## System Architecture

  

```mermaid

flowchart TD

U[User] --> F[React Web Application]

C[Webcam] --> I[Head and Hand Tracking]

M[Microphone] --> V[Voice Controller]

I --> A[Action Handling]

V --> A

A --> F

A --> E[Chrome Extension]

E --> W[Supported Websites]

F --> S[Supabase Auth and Profiles]

F -->|Authenticated PPTX upload| B[Express Backend on AWS EC2]

B -->|Verify access token| S

B --> L[LibreOffice Conversion]

L -->|PDF result| B

B -->|PDF response| F

```

  

The frontend, served by Nginx on AWS EC2, manages the user interface and input controllers. Supabase handles authentication and user profiles. The backend processes PowerPoint conversion requests, while the Chrome extension extends supported interactions beyond the web application.

  



<!-- ![Landing page](docs/screenshots/landing.png) -->

<!-- ![Dashboard](docs/screenshots/dashboard.png) -->

<!-- ![Calibration](docs/screenshots/calibration.png) -->

<!-- ![Document viewer](docs/screenshots/documents.png) -->

<!-- ![Chrome extension](docs/screenshots/extension.png) -->

  

## Getting Started

  

### Prerequisites

  

- Node.js and npm (use a version compatible with the repository)

- Git

- Google Chrome

- Webcam and microphone for the relevant input methods

- Supabase project with Google OAuth configured

- LibreOffice for local PowerPoint conversion

  

### 1. Clone the repository

  

```bash

git  clone  https://github.com/sristipujari297/VisualFlow.git

cd  VisualFlow

```

  

### 2. Set up the frontend

  

```bash

cd  frontend

npm  ci

```

  

Create a `.env.local` file and configure the Supabase project URL, public client key and backend API URL using the variable names expected by the frontend source code.

  

Configure Google OAuth in Supabase and allow the local and production authentication callback URLs.

  

```bash

npm  run  dev

```

  

Open the local URL printed by Vite.

  

### 3. Set up the backend

  

Open another terminal from the repository root:

  

```bash

cd  backend

npm  ci

```

  

Create a `.env` file using `backend/.env.example` as a reference. Configure Supabase authentication, the server port and any required conversion settings. Ensure LibreOffice is installed and accessible to the backend.

  

```bash

npm  run  build

node  dist/index.js

```

  

If the compiled entry point differs, use the start command defined in `backend/package.json` instead.

  

The backend is configured to use port 5000 in the existing deployment. Check its health endpoint:

  

```bash

curl  http://localhost:5000/api/health

```

  

### 4. Install the Chrome extension

  

1. Locate the Chrome extension source directory in the repository.

2. Install its dependencies and build it using the scripts defined in its `package.json`.

3. Open `chrome://extensions` in Google Chrome.

4. Enable **Developer mode**.

5. Click **Load unpacked** and select the built extension directory containing `manifest.json`.

6. Sign in to VisualFlow and connect the extension.

7. Grant the necessary permissions and test the controls on a supported website.

  

Ensure that the extension's configured application origin matches the frontend URL you are using. Reload the extension after rebuilding it.

  

## Environment Configuration

  

| Component | Required configuration |



| Frontend | Supabase URL, public client key, backend API URL |

| Backend | Supabase authentication configuration, server port, conversion settings |

| Supabase | Google OAuth credentials, allowed redirect URLs, profiles table and profile creation trigger |

| Chrome extension | Application origin, allowed hosts and messaging configuration |

  

Use the exact environment variable names defined in the repository. Never commit private credentials, OAuth secrets, service-role keys or populated `.env` files. Frontend `VITE_` variables are exposed to the browser and must not contain private secrets.

  

## Backend API

  

| Method | Endpoint | Purpose | Authentication |


| GET | `/api/health` | Check backend availability | Public |

| POST | `/api/documents/convert` | Convert a PowerPoint file to PDF | Supabase Bearer token |

  

The conversion service receives a PPTX file, validates it, converts it using LibreOffice and returns the generated PDF for viewing in the frontend.

  

## Security and Reliability

  

The backend incorporates safeguards for document processing, including:

  

- Supabase access-token verification for conversion requests.

- Request rate limiting and file upload validation.

- PPTX archive structure validation and decompression limits.

- Conversion timeouts and concurrency limits.

- Temporary file cleanup.

- Bubblewrap isolation on the configured Linux deployment.

  

These safeguards reduce risk but do not constitute an independent security audit.

  

## Deployment

  

VisualFlow is self-hosted on a single AWS EC2 instance running Ubuntu. Nginx serves the production React build and reverse-proxies API requests to the Express backend, which runs under PM2.

  

| Component | Platform |



| Cloud infrastructure | AWS EC2 |

| Operating system | Ubuntu |

| Frontend | React production build served by Nginx |

| Backend | Node.js and Express on the same EC2 instance |

| Reverse proxy | Nginx |

| Backend process management | PM2 |

| Authentication and database | Supabase |


| Custom domain | [visualflow.cv](https://visualflow.cv/) |

  

### Deployment Architecture

  

```mermaid

flowchart TD

U[User Browser] --> D[Cloudflare DNS / visualflow.cv]

D --> N

subgraph EC2[AWS EC2 - Ubuntu]

N[Nginx]

N --> F[React Production Build]

N -->|API reverse proxy| B[Express Backend - Port 5000]

P[PM2] -. manages .-> B

B --> L[LibreOffice / Bubblewrap]

end

F --> S[Supabase Auth and PostgreSQL]

B -->|Token verification| S

```

  

Both application layers are hosted on the same server. Production configuration must include the correct API URL, authentication callback URLs, allowed origins and Chrome extension host permissions. Nginx should handle SPA route fallback and proxy API traffic to the backend. The exact server configuration is deployment-specific.

  

  






---

  

