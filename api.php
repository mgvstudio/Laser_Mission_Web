<?php
/**
 * Laser Mission · sala multijugador por sondeo (sin websockets: funciona en hosting PHP normal).
 * Cada lente manda su pose ~5 veces por segundo y recibe: hora del servidor, anfitrion, estado de la mision y jugadores.
 * El anfitrion (el primero que entra; si se va, pasa al siguiente) es el unico que puede escribir el estado.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$raw = file_get_contents('php://input');
if (strlen($raw) > 12000) { http_response_code(413); echo '{"ok":false}'; exit; }
$in = json_decode($raw, true);
if (!is_array($in)) { echo '{"ok":false,"error":"json"}'; exit; }

$room = preg_replace('/[^A-Z0-9]/', '', strtoupper(substr((string)($in['room'] ?? ''), 0, 10)));
if ($room === '') $room = 'AWS';
$id = preg_replace('/[^a-z0-9]/i', '', substr((string)($in['id'] ?? ''), 0, 12));
if ($id === '') { echo '{"ok":false,"error":"id"}'; exit; }
$name = trim(mb_substr(preg_replace('/[^\p{L}\p{N} _\-]/u', '', (string)($in['name'] ?? 'Jugador')), 0, 14));
if ($name === '') $name = 'Jugador';

$dir = __DIR__ . '/rooms';
if (!is_dir($dir)) @mkdir($dir, 0775, true);
if (!is_writable($dir)) $dir = sys_get_temp_dir();
$file = $dir . '/laser_' . $room . '.json';

$fp = fopen($file, 'c+');
if (!$fp) { echo '{"ok":false,"error":"store"}'; exit; }
flock($fp, LOCK_EX);
$data = json_decode(stream_get_contents($fp), true);
if (!is_array($data) || !isset($data['players']) || !is_array($data['players'])) $data = ['players' => [], 'host' => null, 'state' => null];
$now = (int)round(microtime(true) * 1000);

// jugadores que dejaron de responder
foreach ($data['players'] as $pid => $p) {
    if ($now - (int)($p['t'] ?? 0) > 6000) unset($data['players'][$pid]);
}

// sala vacia (antes de registrar a quien entra): se reinicia para no heredar una mision vieja
if (!count($data['players']) && $now - (int)($data['hostT'] ?? 0) > 45000) { $data['state'] = null; $data['host'] = null; }

$spectator = !empty($in['spec']);   // pantalla de espectador: solo mira, no cuenta como jugador
if (!empty($in['leave'])) {
    unset($data['players'][$id]);
    if (($data['host'] ?? null) === $id) $data['host'] = null;
} elseif (!$spectator) {
    $isNew = !isset($data['players'][$id]);
    if ($isNew && count($data['players']) >= 8) {
        flock($fp, LOCK_UN); fclose($fp);
        echo '{"ok":false,"error":"full"}'; exit;
    }
    $color = $isNew ? 0 : (int)$data['players'][$id]['color'];
    if ($isNew) {
        $used = array_column($data['players'], 'color');
        while (in_array($color, $used, true)) $color++;
    }
    $pose = $in['pose'] ?? null;
    if (!is_array($pose) || strlen(json_encode($pose)) > 400) $pose = null;
    $data['players'][$id] = ['name' => $name, 'color' => $color, 'pose' => $pose, 't' => $now];
}

// anfitrion: se conserva mientras siga conectado; si no, pasa al que mas tiempo lleva
// El administrador conserva su lugar aunque se quite los lentes un momento (hasta 45 s sin responder).
if (($data['host'] ?? null) === $id && !$spectator) $data['hostT'] = $now;
$hostHere = $data['host'] && isset($data['players'][$data['host']]);
// con la mision en curso (cuenta regresiva o corriendo) no se espera los 45 s: el puesto pasa de inmediato para que la partida no se congele
$missionOn = is_array($data['state'] ?? null) && in_array((int)($data['state']['phase'] ?? 0), [1, 2], true);
if (!$hostHere && (!$data['host'] || $missionOn || $now - (int)($data['hostT'] ?? 0) > 45000)) {
    $data['host'] = count($data['players']) ? (string)array_key_first($data['players']) : null;
    $data['hostT'] = $now;
}
if (!$spectator && $data['host'] === $id && isset($in['state']) && is_array($in['state']) && strlen(json_encode($in['state'])) < 6000) {
    $data['state'] = $in['state'];
}
ftruncate($fp, 0);
rewind($fp);
fwrite($fp, json_encode($data));
fflush($fp);
flock($fp, LOCK_UN);
fclose($fp);

echo json_encode(['ok' => true, 'now' => $now, 'host' => $data['host'], 'state' => $data['state'], 'players' => (object)$data['players']]);
