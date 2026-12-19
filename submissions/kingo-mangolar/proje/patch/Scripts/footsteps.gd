extends Node
## Ayak sesleri. Player3D'nin altında durur, oyuncunun "footstep" ve "landed"
## sinyallerini dinler (player_controller_3d.gd bu sinyalleri yürüme sallanmasıyla
## senkron gönderir). Her adımda 11 kayıttan rastgele biri çalınır.

const STEP_PATHS: Array[String] = [
	"res://Assets/Audio/Footsteps/concrete_step_01.wav",
	"res://Assets/Audio/Footsteps/concrete_step_02.wav",
	"res://Assets/Audio/Footsteps/concrete_step_03.wav",
	"res://Assets/Audio/Footsteps/concrete_step_04.wav",
	"res://Assets/Audio/Footsteps/concrete_step_05.wav",
	"res://Assets/Audio/Footsteps/concrete_step_06.wav",
	"res://Assets/Audio/Footsteps/concrete_step_07.wav",
	"res://Assets/Audio/Footsteps/concrete_step_08.wav",
	"res://Assets/Audio/Footsteps/concrete_step_09.wav",
	"res://Assets/Audio/Footsteps/concrete_step_10.wav",
	"res://Assets/Audio/Footsteps/concrete_step_11.wav",
]

## Çim adımları: videodan kesilen gerçek kayıtlar (grass_step_01 ... grass_step_14)
const GRASS_COUNT := 14
const GRASS_PATH := "res://Assets/Audio/Footsteps/grass_step_%02d.wav"

## Bu modellerin üstünde yürürken beton sesi çalar (sahne dosyası yolunda geçen parçalar).
## Bunların dışındaki her yer, toprak yol dahil, çim sesi çıkarır.
const CONCRETE_SCENE_KEYS: Array[String] = ["Floor_UnevenBrick"]
## Tapınak zemini de beton: bu klasördeki "Floor..." isimli parçalar.
const TEMPLE_SCENE_KEY := "dungeon_rune_room"

## Çim adımlarının sesi (betona göre ayar; 0 = aynı seviye, eksi = daha kısık).
@export var grass_volume_offset_db: float = -2.0

## Adım sesi seviyesi (dB). Müzik -12 dB'de, adımlar onun üstünde duyulur.
@export var volume_db: float = -4.0
## Her adımda sesin tonu bu kadar rastgele değişir (tekrar hissini azaltır).
@export_range(0.0, 0.3, 0.01) var pitch_variation: float = 0.06
## Yere inince adım sesi ne kadar daha yüksek ve kalın çalsın.
@export var landing_boost_db: float = 3.0

var _steps: Array[AudioStream] = []
var _grass_steps: Array[AudioStream] = []
var _surfaces: Array[Dictionary] = []   # beton sayılan zeminler: {mesh, aabb}
var _scanned := false
var _players: Array[AudioStreamPlayer] = []
var _next_player: int = 0
var _last_index: int = -1


func _ready() -> void:
	for path in STEP_PATHS:
		_steps.append(load(path))
	for i in range(1, GRASS_COUNT + 1):
		var stream := load(GRASS_PATH % i) as AudioStream
		if stream:
			_grass_steps.append(stream)

	# İki oynatıcı sırayla kullanılır: hızlı koşarken bir adımın sonu kesilmesin.
	for i in 2:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_players.append(p)

	var player := get_parent()
	if player.has_signal("footstep"):
		player.connect("footstep", _on_footstep)
	if player.has_signal("landed"):
		player.connect("landed", _on_landed)


func _on_footstep() -> void:
	_play(volume_db, 1.0)


func _on_landed() -> void:
	_play(volume_db + landing_boost_db, 0.85)


func _play(db: float, base_pitch: float) -> void:
	var on_grass := not _on_concrete() and not _grass_steps.is_empty()
	var pool: Array[AudioStream] = _grass_steps if on_grass else _steps
	if pool.is_empty():
		return
	if on_grass:
		db += grass_volume_offset_db

	# Arka arkaya aynı kaydı çalma (yüzey değişince sayaç karışmasın diye havuza göre).
	var index := randi() % pool.size()
	if index == _last_index and pool.size() > 1:
		index = (index + 1) % pool.size()
	_last_index = index

	var p := _players[_next_player]
	_next_player = (_next_player + 1) % _players.size()
	p.stream = pool[index]
	p.volume_db = db
	p.pitch_scale = base_pitch + randf_range(-pitch_variation, pitch_variation)
	p.play()


# ------------------------------------------------------------ ZEMİN TÜRÜ

## Oyuncu beton sayılan bir zeminin (ev zemini, yol, tapınak) üstünde mi?
func _on_concrete() -> bool:
	if not _scanned:
		_scan_surfaces()
	var body := get_parent() as Node3D
	if body == null:
		return false
	var pos := body.global_position
	for surface in _surfaces:
		var mesh: MeshInstance3D = surface["mesh"]
		if not is_instance_valid(mesh):
			continue
		var aabb: AABB = surface["aabb"]
		var local := mesh.global_transform.affine_inverse() * pos
		if local.x < aabb.position.x or local.x > aabb.end.x:
			continue
		if local.z < aabb.position.z or local.z > aabb.end.z:
			continue
		# Zeminin yüzeyi ayaklarımızın hemen altında olmalı
		var top := (mesh.global_transform * Vector3(local.x, aabb.end.y, local.z)).y
		var height := pos.y - top
		if height > -0.5 and height < 1.5:
			return true
	return false


## Sahneyi bir kere tarar, beton sayılan zeminleri listeler.
func _scan_surfaces() -> void:
	_scanned = true
	_surfaces.clear()
	_collect_surfaces(get_tree().current_scene, "")


func _collect_surfaces(node: Node, scene_path: String) -> void:
	if node.scene_file_path != "":
		scene_path = node.scene_file_path # en yakın model/sahne dosyası
	if node is MeshInstance3D and node.mesh != null and _is_concrete_mesh(node, scene_path):
		_surfaces.append({"mesh": node, "aabb": node.mesh.get_aabb()})
	for child in node.get_children():
		_collect_surfaces(child, scene_path)


func _is_concrete_mesh(mesh: MeshInstance3D, scene_path: String) -> bool:
	for key in CONCRETE_SCENE_KEYS:
		if scene_path.contains(key):
			return true
	return scene_path.contains(TEMPLE_SCENE_KEY) and String(mesh.name).begins_with("Floor")
