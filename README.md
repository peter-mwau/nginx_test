# Nginx Reverse Proxy Test Project

This project demonstrates how to place Nginx in front of multiple Node.js application instances running in Docker, then expose the application through HTTPS with a redirect from a secondary HTTP port.

The final result is:

- Three Express application containers running on ports `4001`, `4002`, and `4003`
- An Nginx upstream using `least_conn` load balancing
- Nginx serving the application on `443` with SSL enabled
- Port `8080` redirecting requests to `https://...`

## Project Structure

- `server.js`: Express server serving `index.html`
- `index.html`: static page returned by the Node application
- `Dockerfile`: builds the Node.js application image
- `docker-compose.yaml`: starts three app containers
- `package.json`: Node project metadata and dependencies
- `nginx-certs/`: self-signed certificate and key used by Nginx
- `/etc/nginx/nginx.conf`: system-level Nginx configuration used for the reverse proxy and SSL setup

## Application Architecture

Nginx sits in front of three Node.js containers:

- `app1` -> `127.0.0.1:4001`
- `app2` -> `127.0.0.1:4002`
- `app3` -> `127.0.0.1:4003`

The Node application itself listens on port `4000` inside each container, and Docker maps them to different host ports.

Nginx defines an upstream named `nodejs_cluster` and forwards traffic from the HTTPS server block to those three backends.

## What We Built

### 1. Node.js application

The Express app:

- listens on port `4000`
- serves `index.html` on `/`
- logs which container handled the request using the `APP_NAME` environment variable

### 2. Dockerized multi-instance setup

The `docker-compose.yaml` file starts three separate instances of the same application:

- `app1` mapped to `4001:4000`
- `app2` mapped to `4002:4000`
- `app3` mapped to `4003:4000`

This gives Nginx multiple upstream targets to balance across.

### 3. Nginx load balancing

We configured this upstream block:

```nginx
upstream nodejs_cluster {
    least_conn;
    server 127.0.0.1:4001;
    server 127.0.0.1:4002;
    server 127.0.0.1:4003;
}
```

This tells Nginx to forward traffic to whichever backend currently has the fewest active connections.

### 4. HTTPS termination in Nginx

The main Nginx server block now listens on `443 ssl` and proxies traffic to the upstream cluster.

SSL is enabled using:

- `nginx-certs/nginx-selfsigned.crt`
- `nginx-certs/nginx-selfsigned.key`

### 5. Redirect behavior

The secondary Nginx server block listens on port `8080` and redirects traffic to HTTPS:

```nginx
return 301 https://$host$request_uri;
```

This means requests to `http://localhost:8080` are redirected to the HTTPS endpoint.

## Steps We Went Through

### Step 1. Reviewed the initial Nginx configuration

We first checked whether the original reverse proxy configuration was structurally valid.

What was already correct:

- upstream block syntax
- proxying to the Node.js cluster
- forwarded proxy headers

At that stage, the Nginx syntax test passed.

### Step 2. Changed port `8080` from proxying to redirecting

Originally, both server blocks proxied to the Node cluster. The requirement changed so that the second server block on `8080` should redirect instead of proxy.

We updated the `location /` block for the `8080` server from proxy settings to:

```nginx
return 301 http://$host$request_uri;
```

After that change, `nginx -t` passed and Nginx was reloaded successfully.

### Step 3. Investigated the `404 Not Found`

After the redirect change, a `404 Not Found` response appeared.

We investigated by:

- checking the response from port `8080`
- checking the response from port `80`
- reading the Node.js application source
- reviewing `docker-compose.yaml`
- reviewing the `Dockerfile`

What we found:

- port `8080` was redirecting correctly
- the Express app had a valid `/` route serving `index.html`
- the backend services needed to be running and reachable for proxying to work correctly

### Step 4. Confirmed the Docker containers are the backends

We verified that the project uses Docker Compose to provide the three backend instances.

That clarified the architecture:

- Nginx expects services on `4001`, `4002`, and `4003`
- those ports are supplied by the three Docker containers

### Step 5. Added SSL support

The configuration was then updated to use SSL on port `443`.

At that point, the `8080` redirect also needed to change, because redirecting to plain HTTP no longer matched the intended setup. The redirect target was updated from:

```nginx
http://$host$request_uri
```

to:

```nginx
https://$host$request_uri
```

### Step 6. Fixed the SSL certificate path error

After SSL was added, Nginx failed validation with:

```text
invalid number of arguments in "ssl_certificate" directive
```

Cause:

- the certificate path and key path had been split across multiple lines, which broke the Nginx directive syntax

Fix:

- rewrote both directives as single-line absolute paths

Correct form:

```nginx
ssl_certificate      /home/pierre/Desktop/pierre/Test_Projects/nginx_test/nginx-certs/nginx-selfsigned.crt;
ssl_certificate_key  /home/pierre/Desktop/pierre/Test_Projects/nginx_test/nginx-certs/nginx-selfsigned.key;
```

### Step 7. Revalidated and reloaded Nginx

After fixing the SSL directives:

- `sudo nginx -t` succeeded
- `sudo nginx -T` showed the full expanded configuration and confirmed it parsed correctly
- `sudo systemctl reload nginx` succeeded

### Step 8. Verified the backend services and HTTPS endpoint

We then confirmed:

- the three Docker Compose services were running
- Nginx was responding on `443`
- HTTPS requests successfully returned `200 OK`

The successful check used:

```bash
curl -k -I https://127.0.0.1/
```

The `-k` flag was necessary because the certificate is self-signed.

## Commands Used During Setup and Validation

### Validate Nginx syntax

```bash
sudo nginx -t
```

### Print the full active Nginx configuration

```bash
sudo nginx -T
```

### Reload Nginx after config changes

```bash
sudo systemctl reload nginx
```

### Check Docker Compose services

```bash
docker compose ps
```

### Test the redirect on port `8080`

```bash
curl -I http://127.0.0.1:8080/
```

Expected result:

- `301 Moved Permanently`
- `Location: https://127.0.0.1/`

### Test the HTTPS endpoint

```bash
curl -k -I https://127.0.0.1/
```

Expected result:

- `200 OK`

## Current Nginx Behavior

The active behavior is now:

- `https://localhost` or `https://127.0.0.1` -> proxied to the Node.js cluster
- `http://localhost:8080` -> redirected to HTTPS

Important note:

- port `80` is not currently configured as an HTTP-to-HTTPS redirect
- only `8080` performs the redirect in the current setup

If you want standard web behavior, the next improvement would be to use port `80` for the redirect and keep `443` for the secure app entrypoint.

## What We Explored

During the process, we explored:

- whether the original Nginx reverse proxy syntax was valid
- whether `8080` should proxy or redirect
- why a `404 Not Found` response appeared
- whether the backend route `/` existed in the Node application
- whether Docker containers were required and running
- whether the SSL certificate files existed
- whether Nginx could parse the SSL configuration correctly
- whether HTTPS was reachable after reload

## What We Tested

We tested:

- Nginx syntax with `nginx -t`
- full effective config with `nginx -T`
- HTTP headers on `8080`
- HTTPS headers on `443`
- Docker Compose container status
- existence of certificate and key files

## What We Achieved

At the end of the work, the project has:

- a working three-container Node.js backend cluster
- a working Nginx reverse proxy upstream configuration
- working SSL termination on `443`
- working redirect from `8080` to HTTPS
- validated Nginx configuration and successful reload

## Known Limitations

- The SSL certificate is self-signed, so browsers will show a warning unless the certificate is trusted locally.
- Port `80` is not currently configured.
- There are no automated tests defined in `package.json`.

## How to Run the Project

### Start the application containers

```bash
docker compose up -d --build
```

### Validate the Nginx configuration

```bash
sudo nginx -t
```

### Reload Nginx

```bash
sudo systemctl reload nginx
```

### Open the application

Use one of the following:

- `https://localhost`
- `https://127.0.0.1`
- `http://localhost:8080` and let it redirect to HTTPS

## Recommended Next Step

If you want this to behave like a typical production HTTPS site, the most useful next change is:

- add a server block on port `80` that redirects to `https://$host$request_uri`

That would make plain HTTP requests redirect automatically without requiring `8080`.
