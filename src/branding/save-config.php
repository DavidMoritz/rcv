<?php
header('Content-Type: application/json');

$input = json_decode(file_get_contents('php://input'), true);

if (!$input || empty($input['organization']['name'])) {
    echo json_encode(['success' => false, 'error' => 'Invalid configuration data.']);
    exit;
}

$dir = __DIR__ . '/submissions';
if (!is_dir($dir)) {
    mkdir($dir, 0755, true);
}

$slug = preg_replace('/[^a-z0-9]+/', '-', strtolower($input['organization']['name']));
$slug = trim($slug, '-');
$timestamp = date('Y-m-d_His');
$filename = $dir . '/' . $slug . '_' . $timestamp . '.json';

file_put_contents($filename, json_encode($input, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

// Send email notification
$to = 'davidmoritz@gmail.com';
$subject = 'Branding Config Submitted: ' . $input['organization']['name'];
$body = "New branding configuration submitted.\n\n";
$body .= "Organization: " . $input['organization']['name'] . "\n";
$body .= "Contact: " . ($input['organization']['contactName'] ?? '') . "\n";
$body .= "Email: " . ($input['organization']['contactEmail'] ?? '') . "\n";
$body .= "Submitted: " . ($input['generatedAt'] ?? date('c')) . "\n";
$body .= "\nSaved to: " . $filename . "\n";
$headers = 'From: noreply@rankedchoices.com';

@mail($to, $subject, $body, $headers);

echo json_encode(['success' => true]);
