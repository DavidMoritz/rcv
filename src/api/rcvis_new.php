<?php
require_once("config.php");

$id = $_GET['id'];

// Guard against missing file upload (e.g. canceled request, network hiccup)
if (empty($_FILES['jsonFile']['tmp_name'])) {
  http_response_code(400);
  echo json_encode(['error' => 'No JSON file received.']);
  exit;
}

// Look up the ballot creator's rcvisInfo API key
$apiKey = defined('APIKEY') ? APIKEY : '';
$keyQuery = "
  SELECT u.rcvisInfo
  FROM ballots b
  JOIN users u ON u.id = b.createdBy
  WHERE b.id = :id";
$sth = $dbh->prepare($keyQuery);
$sth->execute([':id' => $id]);
$row = $sth->fetch(PDO::FETCH_ASSOC);
if ($row && !empty($row['rcvisInfo'])) {
  $info = json_decode($row['rcvisInfo'], true);
  if ($info && !empty($info['apiKey'])) {
    $apiKey = $info['apiKey'];
  }
}

// Upload to rcvis.com
$ch = curl_init();
$cfile = curl_file_create($_FILES['jsonFile']['tmp_name'], $_FILES['jsonFile']['type'], 'jsonFile');

curl_setopt($ch, CURLOPT_URL, "https://www.rcvis.com/api/visualizations/");
curl_setopt($ch, CURLOPT_POST, 1);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, 1);
curl_setopt($ch, CURLOPT_POSTFIELDS, array('jsonFile' => $cfile));
curl_setopt($ch, CURLOPT_HTTPHEADER, array('Authorization: Token ' . $apiKey, 'Content-Type: multipart/form-data'));

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

if ($httpCode >= 200 && $httpCode < 300) {
  echo $response;
} else {
  http_response_code($httpCode ?: 502);
  echo json_encode([
    'error' => 'RCVis API error (HTTP ' . $httpCode . '). Check that your API key is valid.',
    'detail' => $response,
  ]);
}

?>
