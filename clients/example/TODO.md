# New Client Onboarding

## 1. Create client directory

```bash
cp -r clients/example clients/<name>
```

Update `setup.md` and `branding.json` with the client's info.

## 2. Server setup (manual — cPanel / WHM)

- [ ] Create subdomain: `<name>.rankedchoices.com`
- [ ] Create MySQL database + user
- [ ] Record DB name, user, password in `clients/<name>/setup.md`

## 3. Import database schema

Skip lines 1-14 of the schema (they reference `rcv_db`, which won't match the client's DB name).

```bash
sed -n '15,$p' src/api/setup-database-prod.sql | ssh -p 18765 -i ~/.ssh/id_rsa_siteground \
  u765-w1rntqx8trbi@ssh.rankedchoices.com \
  "mysql -u <DB_USER> -p'<DB_PASS>' <DB_NAME> 2>/dev/null"
```

Verify:
```bash
ssh -p 18765 -i ~/.ssh/id_rsa_siteground u765-w1rntqx8trbi@ssh.rankedchoices.com \
  "mysql -u <DB_USER> -p'<DB_PASS>' <DB_NAME> -e 'SHOW TABLES' 2>/dev/null"
```

Expected: `ballot_codes`, `ballot_management_tokens`, `ballots`, `cached_info`,
`contributions`, `entries`, `random_codes`, `users`, `voter_group_fields`,
`voter_group_options`, `votes`

## 4. Client branding

- [ ] Get logo from client → save as `clients/<name>/img/logo.png`
- [ ] Extract colors from logo → update `branding.json`
- [ ] Write custom CSS → `clients/<name>/custom.css`
- [ ] (Optional) Override pages → `clients/<name>/pages/home.html`, etc.

## 5. Deploy

```bash
./deploy.sh --client <name>
```

This will:
1. Build with page overrides (if `pages/` exists)
2. Generate `client-config.js` from `branding.json`
3. Copy all images from `img/` + generate favicons from `logo.png`
4. Copy `custom.css` as `client-custom.css`
5. rsync to the subdomain
6. Smoke test the site

## 6. Create config.php on server

Write **after** deploy (rsync creates the `api/` directory).

```bash
ssh -p 18765 -i ~/.ssh/id_rsa_siteground u765-w1rntqx8trbi@ssh.rankedchoices.com \
  'cat > ~/www/<name>.rankedchoices.com/public_html/api/config.php' << 'EOF'
<?php

if (defined('PHPUNIT_RUNNING')) return;

define('SERVER', 'localhost');
define('USERNAME', '<DB_USER>');
define('PASSWORD', '<DB_PASS>');
define('DB', '<DB_NAME>');
define('APIKEY', '0beebf9acc9f0ced9842508576c4b3e1c4173f80');

$adminPassword = '<ADMIN_PASSWORD>';

try {
    $dbh = new PDO('mysql:host=' . SERVER . ';dbname=' . DB, USERNAME, PASSWORD, array(PDO::ATTR_PERSISTENT => true));
} catch (PDOException $e) {
    die($e->getMessage());
}

?>
EOF
```

## 7. Smoke test

```bash
# API responds
curl -s "https://<name>.rankedchoices.com/api/get-ballots.php" \
  -X POST -H "Content-Type: application/json" -d '{}'
# Expected: "failed to supply Created By" (means API + DB connected)

# Site loads
curl -sI "https://<name>.rankedchoices.com/" | head -3
# Expected: HTTP/2 200
```

## 8. Create staff account + notify client

- [ ] Create admin user in client's database
- [ ] Send client: site URL, login credentials, branding wizard URL + password

## File structure

```
clients/<name>/
  setup.md        — credentials, checklist, status
  branding.json   — colors, org info, landing page text
  custom.css      — CSS overrides (loaded after main stylesheet)
  img/            — all images (copied to /img/ on deploy)
    logo.png      — primary logo (also used for favicons)
  pages/          — page overrides (used at build time)
    home.html     — custom homepage (optional)
```

## Gotchas

- **Schema import**: MUST skip lines 1-14 (CREATE DATABASE/USER/USE block)
- **config.php**: Write AFTER rsync — rsync creates the `api/` directory
- **rsync --delete** is safe — `api/config.php` is excluded
- **Smoke test**: Use `get-ballots.php`, not `get-settings.php` (no settings table)
- **Page overrides**: Requires `CLIENT=<name>` build — the deploy script handles this automatically when `pages/` exists
