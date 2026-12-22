#!/bin/bash
set -e

# Load config
CONFIG_FILE="$(dirname "$0")/.deploy-config"
if [ ! -f "$CONFIG_FILE" ]; then
    echo "Error: .deploy-config not found. Copy from template and fill in your credentials."
    exit 1
fi
source "$CONFIG_FILE"

# Validate config
if [ "$SFTP_HOST" = "your-host.com" ] || [ -z "$SFTP_HOST" ]; then
    echo "Error: Please configure .deploy-config with your SFTP credentials."
    exit 1
fi

check_paypal_donations() {
    # Skip if PayPal credentials aren't configured
    if [ -z "$PAYPAL_CLIENT_ID" ] || [ "$PAYPAL_CLIENT_ID" = "your-client-id" ] || \
       [ -z "$PAYPAL_SECRET" ] || [ "$PAYPAL_SECRET" = "your-secret" ]; then
        return 0
    fi

    echo "Checking for new donations..."

    LAST_CHECK_FILE="$(dirname "$0")/.paypal-last-check"

    # Default to 30 days ago on first run
    if [ -f "$LAST_CHECK_FILE" ]; then
        SINCE=$(cat "$LAST_CHECK_FILE")
    else
        SINCE=$(date -u -v-30d '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date -u -d '30 days ago' '+%Y-%m-%dT%H:%M:%SZ')
    fi

    NOW=$(date -u '+%Y-%m-%dT%H:%M:%SZ')

    # Get OAuth token
    TOKEN_RESPONSE=$(curl -s -X POST "https://api-m.paypal.com/v1/oauth2/token" \
        -u "$PAYPAL_CLIENT_ID:$PAYPAL_SECRET" \
        -d "grant_type=client_credentials" 2>/dev/null)

    ACCESS_TOKEN=$(echo "$TOKEN_RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin).get('access_token',''))" 2>/dev/null)

    if [ -z "$ACCESS_TOKEN" ]; then
        echo "  (Could not authenticate with PayPal — skipping)"
        echo ""
        return 0
    fi

    # Query transactions since last check
    TXN_RESPONSE=$(curl -s -G "https://api-m.paypal.com/v1/reporting/transactions" \
        --data-urlencode "start_date=$SINCE" \
        --data-urlencode "end_date=$NOW" \
        --data-urlencode "transaction_type=T0100" \
        --data-urlencode "fields=transaction_info,payer_info" \
        -H "Authorization: Bearer $ACCESS_TOKEN" \
        -H "Content-Type: application/json" 2>/dev/null)

    # Parse and display donations
    python3 -c "
import sys, json

try:
    data = json.loads(sys.stdin.read())
except (json.JSONDecodeError, ValueError):
    sys.exit(0)

txns = data.get('transaction_details', [])

# Filter to incoming payments (positive amounts, completed)
donations = []
for t in txns:
    info = t.get('transaction_info', {})
    payer = t.get('payer_info', {})
    amount = info.get('transaction_amount', {})
    value = float(amount.get('value', '0'))
    status = info.get('transaction_status', '')
    if value > 0 and status == 'S':
        name = payer.get('payer_name', {})
        full_name = '{} {}'.format(
            name.get('given_name', ''),
            name.get('surname', '')
        ).strip() or 'Anonymous'
        date = info.get('transaction_initiation_date', '')[:10]
        currency = amount.get('currency_code', 'USD')
        donations.append((date, full_name, currency, value))

if not donations:
    print('  No new donations.')
    print()
    sys.exit(0)

print()
print('  *** New Donations! ***')
print('  ' + '-' * 45)
for date, name, currency, value in donations:
    print('  {}  {:<22s} {} {:>7.2f}'.format(date, name, currency, value))
print('  ' + '-' * 45)
print('  Total: {} donation(s)'.format(len(donations)))
print()
" <<< "$TXN_RESPONSE"

    # Update last-check timestamp
    echo "$NOW" > "$LAST_CHECK_FILE"
}

# Parse arguments
DEPLOY_CLIENT=""
DEPLOY_ALL_CLIENTS=false
VERSION_BUMP="patch"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --minor)
            VERSION_BUMP="minor"
            shift
            ;;
        --client)
            DEPLOY_CLIENT="$2"
            shift 2
            ;;
        --all-clients)
            DEPLOY_ALL_CLIENTS=true
            shift
            ;;
        *)
            echo "Unknown option: $1"
            echo "Usage: ./deploy.sh [--minor] [--client <name> | --all-clients]"
            exit 1
            ;;
    esac
done

SCRIPT_DIR="$(dirname "$0")"
CLIENTS_DIR="$SCRIPT_DIR/clients"
TEMPLATE_FILE="$SCRIPT_DIR/.ai-workspace/subdomain-business/client-config-template.js"

# Build and deploy a single client subdomain
deploy_client() {
    local CLIENT_NAME="$1"
    local CLIENT_DIR="$CLIENTS_DIR/$CLIENT_NAME"
    local BRANDING_FILE="$CLIENT_DIR/branding.json"
    local DIST_CLIENT="$SCRIPT_DIR/dist-clients/$CLIENT_NAME"

    if [ ! -f "$BRANDING_FILE" ]; then
        echo "Error: branding.json not found for client '$CLIENT_NAME' at $BRANDING_FILE"
        return 1
    fi

    # Extract subdomain from branding.json
    local SUBDOMAIN
    SUBDOMAIN=$(python3 -c "import json; print(json.load(open('$BRANDING_FILE'))['organization']['subdomain'])")

    echo ""
    echo "=== Building client: $CLIENT_NAME ==="

    # 1. Build with client overrides (or copy main dist if no page overrides)
    rm -rf "$DIST_CLIENT"
    mkdir -p "$(dirname "$DIST_CLIENT")"
    if [ -d "$CLIENT_DIR/pages" ]; then
        CLIENT="$CLIENT_NAME" npx vite build 2>&1 | tail -1
        cp -r "$SCRIPT_DIR/dist" "$DIST_CLIENT"
    else
        cp -r "$SCRIPT_DIR/dist" "$DIST_CLIENT"
    fi

    # 2. Generate client-config.js from branding.json + template
    python3 -c "
import json
with open('$BRANDING_FILE') as f:
    b = json.load(f)
with open('$TEMPLATE_FILE') as f:
    t = f.read()
replacements = {
    '{{ORG_NAME}}': b['organization']['name'],
    '{{SUBDOMAIN}}': b['organization']['subdomain'],
    '{{CONTACT_NAME}}': b['organization'].get('contactName', ''),
    '{{CONTACT_EMAIL}}': b['organization'].get('contactEmail', ''),
    '{{PRIMARY}}': b['colors']['primary'],
    '{{PRIMARY_DARK}}': b['colors']['primary_dark'],
    '{{LANDING_HEADER}}': b.get('landingHeader', ''),
    '{{LANDING_PARAGRAPH}}': b.get('landingParagraph', ''),
}
for k, v in replacements.items():
    t = t.replace(k, v.replace(chr(92), chr(92)*2).replace(chr(39), chr(92)+chr(39)))
with open('$DIST_CLIENT/client-config.js', 'w') as f:
    f.write(t)
"

    echo "  Generated client-config.js"

    # 3. Copy client images + generate favicons
    if [ -d "$CLIENT_DIR/img" ]; then
        cp -r "$CLIENT_DIR/img/." "$DIST_CLIENT/img/"
        echo "  Copied client images ($(ls "$CLIENT_DIR/img" | wc -l | tr -d ' ') files)"
    fi
    if [ -f "$CLIENT_DIR/img/logo.png" ]; then
        magick "$CLIENT_DIR/img/logo.png" -resize 32x32 -gravity center -extent 32x32 "$DIST_CLIENT/favicon-32x32.png"
        magick "$CLIENT_DIR/img/logo.png" -resize 16x16 -gravity center -extent 16x16 "$DIST_CLIENT/favicon-16x16.png"
        magick "$CLIENT_DIR/img/logo.png" -resize 180x180 -gravity center -extent 180x180 "$DIST_CLIENT/apple-touch-icon.png"
        magick "$CLIENT_DIR/img/logo.png" -resize 32x32 -gravity center -extent 32x32 "$DIST_CLIENT/favicon.ico"
        echo "  Generated favicons from logo"
    fi

    # 4. Copy branding wizard + logo into branding/ directory
    mkdir -p "$DIST_CLIENT/branding"
    if [ -f "$CLIENT_DIR/img/logo.png" ]; then
        cp "$CLIENT_DIR/img/logo.png" "$DIST_CLIENT/branding/logo.png"
    fi
    cp "$BRANDING_FILE" "$DIST_CLIENT/branding/branding.json"

    # 5. Copy custom CSS override if present
    if [ -f "$CLIENT_DIR/custom.css" ]; then
        cp "$CLIENT_DIR/custom.css" "$DIST_CLIENT/client-custom.css"
        echo "  Copied custom CSS override"
    fi

    # 6. Remove config.php from client dist (uses shared production config via symlink)
    rm -f "$DIST_CLIENT/api/config.php"
    rm -f "$DIST_CLIENT/api/.popular-cache.json"

    echo "  Client dist ready at $DIST_CLIENT"

    # 6. Deploy to client subdomain
    local CLIENT_REMOTE_PATH="www/$SUBDOMAIN.rankedchoices.com/public_html"
    echo "  Deploying to $SFTP_HOST:$CLIENT_REMOTE_PATH..."

    rsync -avz --delete \
        --exclude='.popular-cache.json' \
        --exclude='api/config.php' \
        -e "ssh $SSH_OPTS" \
        "$DIST_CLIENT/" "${SFTP_USER}@${SFTP_HOST}:${CLIENT_REMOTE_PATH}/"

    # 7. Smoke test
    echo "  Verifying $SUBDOMAIN.rankedchoices.com..."
    local CLIENT_STATUS
    CLIENT_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "https://$SUBDOMAIN.rankedchoices.com/" 2>/dev/null)
    if [ "$CLIENT_STATUS" = "200" ]; then
        echo "  Client site healthy (HTTP $CLIENT_STATUS)."
    else
        echo "  WARNING: Client site returned HTTP $CLIENT_STATUS"
    fi
}

CLIENT_ONLY=false
if [ -n "$DEPLOY_CLIENT" ] || [ "$DEPLOY_ALL_CLIENTS" = true ]; then
    CLIENT_ONLY=true
fi

# SSH options (needed by both main and client deploys)
SSH_OPTS="-p ${SFTP_PORT:-22}"
if [ -n "$SFTP_KEY_PATH" ]; then
    SSH_OPTS="$SSH_OPTS -i $SFTP_KEY_PATH"
fi

if [ "$CLIENT_ONLY" = true ]; then
    # Client-only deploy: use existing dist/ from last main deploy
    if [ ! -d "$SCRIPT_DIR/dist" ]; then
        echo "Error: dist/ not found. Run ./deploy.sh (without --client) first to build the main site."
        exit 1
    fi
    echo "Using existing dist/ for client deploy..."
else
    # Full main site deploy
    # Bump version number
    VERSION_FILE="$SCRIPT_DIR/.version"
    CURRENT_VERSION=$(cat "$VERSION_FILE")
    IFS='.' read -r MAJOR MINOR PATCH <<< "$CURRENT_VERSION"

    if [[ "$VERSION_BUMP" == "minor" ]]; then
        MINOR=$((MINOR + 1))
        PATCH=0
    else
        PATCH=$((PATCH + 1))
    fi

    NEW_VERSION="$MAJOR.$MINOR.$PATCH"
    echo "$NEW_VERSION" > "$VERSION_FILE"
    sed -i '' "s/Version [0-9]*\.[0-9]*\.[0-9]*/Version $NEW_VERSION/" src/terms-of-service.html
    echo "Version: $CURRENT_VERSION → $NEW_VERSION"

    # Update copyright year to current year
    CURRENT_YEAR=$(date +%Y)
    sed -i '' "s/2016-[0-9]\{4\}/2016-$CURRENT_YEAR/" src/index.html
    echo "Updated copyright year to $CURRENT_YEAR"

    # Run tests first
    echo "Running tests..."
    npm test

    # Install PHP dependencies
    echo "Installing PHP dependencies..."
    (cd src/api && php composer.phar install --no-dev --no-interaction 2>&1 | tail -1)

    # Build
    echo "Building production assets..."
    npm run build

    # Remove local files from dist so they never overwrite production
    rm -f dist/api/config.php
    rm -f dist/api/.popular-cache.json

    # Deploy with rsync over SSH
    echo ""
    echo "Deploying to $SFTP_HOST:$SFTP_REMOTE_PATH..."

    rsync -avz --delete \
        --exclude='.popular-cache.json' \
        --exclude='api/config.php' \
        -e "ssh $SSH_OPTS" \
        dist/ "${SFTP_USER}@${SFTP_HOST}:${SFTP_REMOTE_PATH}/"

    echo ""

    # Verify site is healthy after deploy
    echo "Verifying site health..."
    HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "https://rankedchoices.com/" 2>/dev/null)
    API_RESPONSE=$(curl -s "https://rankedchoices.com/api/get-settings.php" 2>/dev/null | head -c 20)

    if [ "$HTTP_STATUS" != "200" ]; then
        echo "WARNING: Site returned HTTP $HTTP_STATUS — check https://rankedchoices.com immediately!"
    elif echo "$API_RESPONSE" | grep -qi "SQLSTATE"; then
        echo "WARNING: API is returning database errors — config.php may have been overwritten!"
    else
        echo "Site is healthy (HTTP $HTTP_STATUS, API responding)."
    fi

    echo ""
    check_paypal_donations || true

    # Commit and push version bump
    echo "Committing version bump..."
    git add .version src/terms-of-service.html src/index.html
    git commit -m "v$NEW_VERSION"
    git push
fi

# Deploy client subdomains if requested
if [ -n "$DEPLOY_CLIENT" ]; then
    deploy_client "$DEPLOY_CLIENT"
elif [ "$DEPLOY_ALL_CLIENTS" = true ]; then
    if [ -d "$CLIENTS_DIR" ]; then
        for CLIENT_PATH in "$CLIENTS_DIR"/*/; do
            CLIENT_NAME=$(basename "$CLIENT_PATH")
            if [ -f "$CLIENT_PATH/branding.json" ]; then
                deploy_client "$CLIENT_NAME"
            fi
        done
    else
        echo "No clients directory found at $CLIENTS_DIR"
    fi
fi

echo ""
echo "Deploy complete!"
