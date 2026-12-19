extends CharacterBody3D
## Eski koruyucu: hazineyi alınca oyuncuyu arkadan kovalar, yorulmaz.
## guardian_cutscene.gd kaçış başlayınca bunu kendisi oluşturur,
## sahneye elle eklemen gerekmez.

## Oyuncuya yetişince gönderilir.
signal caught

## Başlangıç hızı. Yürüyen oyuncudan (4.0) hızlı, koşandan (6.5) yavaş.
@export var speed: float = 5.0
## Zamanla hızlanır ama bu hızı geçmez. Koşu hızının altında kalsın ki
## koşan oyuncu kurtulabilsin.
@export var max_speed: float = 6.2
## Her saniye eklenen hız (yorulmaz, gittikçe hızlanır).
@export var speed_up_per_second: float = 0.03
## Oyuncuya bu kadar yaklaşırsa yakalar (metre).
@export var catch_distance: float = 1.6
## Oyuncudan bu kadar uzaklaşırsa (takıldıysa) arkasında yeniden belirir.
@export var teleport_distance: float = 45.0
## Yeniden belirirken oyuncunun arkasında durduğu mesafe.
@export var respawn_distance: float = 18.0
@export var height: float = 2.4
@export var gravity: float = 20.0
## Boşsa karanlık gövdeli, kırmızı gözlü deneme modeli çıkar.
@export var model_scene: PackedScene

var target: CharacterBody3D
var _speed_now: float
var _stuck_time := 0.0
var _active := true


func _ready() -> void:
	collision_layer = 0 # oyuncuyu fiziksel olarak engellemesin
	collision_mask = 1  # ağaç / zemin gibi engellere çarpsın
	_speed_now = speed

	var shape := CapsuleShape3D.new()
	shape.height = height
	shape.radius = 0.45
	var col := CollisionShape3D.new()
	col.shape = shape
	col.position.y = height / 2.0
	add_child(col)

	if model_scene:
		add_child(model_scene.instantiate())
	else:
		_build_placeholder()

	# Karanlıkta ve sisin içinde görünsün diye çok hafif kırmızı ışık
	var light := OmniLight3D.new()
	light.light_color = Color(1.0, 0.15, 0.05)
	light.light_energy = 0.8
	light.omni_range = 7.0
	light.position.y = height * 0.7
	add_child(light)


## guardian_cutscene.gd çağırır. temple_pos: tapınağın konumu.
## İlk doğuşta koruyucu oyuncunun arkasında, tapınak tarafında belirir.
func setup(player: CharacterBody3D, temple_pos: Vector3) -> void:
	target = player
	var to_temple := temple_pos - player.global_position
	to_temple.y = 0.0
	if to_temple.length() < 0.5:
		_respawn_behind()
		return
	var dist := clampf(to_temple.length(), 8.0, respawn_distance)
	_place(player.global_position + to_temple.normalized() * dist)


func _physics_process(delta: float) -> void:
	if not _active or not is_instance_valid(target):
		return

	var to_player := target.global_position - global_position
	var flat := Vector3(to_player.x, 0.0, to_player.z)
	var dist := flat.length()

	if dist < catch_distance and absf(to_player.y) < 2.5:
		_active = false
		velocity = Vector3.ZERO
		caught.emit()
		return

	if dist > teleport_distance:
		_respawn_behind()
		return

	_speed_now = minf(_speed_now + speed_up_per_second * delta, max_speed)

	var dir := flat.normalized()
	velocity.x = dir.x * _speed_now
	velocity.z = dir.z * _speed_now
	if is_on_floor():
		velocity.y = -0.5
	else:
		velocity.y -= gravity * delta
	move_and_slide()

	# Yüzü oyuncuya dönük (modelin önü -Z yönünde)
	if dist > 0.1:
		look_at(Vector3(target.global_position.x, global_position.y, target.global_position.z), Vector3.UP)

	# Bir şeye takılıp kaldıysa oyuncunun arkasında yeniden belir
	var real := get_real_velocity()
	if dist > 6.0 and Vector2(real.x, real.z).length() < _speed_now * 0.25:
		_stuck_time += delta
		if _stuck_time > 2.0:
			_stuck_time = 0.0
			_respawn_behind()
	else:
		_stuck_time = 0.0


## Oyuncunun baktığı yönün tersinde, respawn_distance kadar geride belirir.
func _respawn_behind() -> void:
	var back := Vector3.BACK
	var cam := get_viewport().get_camera_3d()
	if cam:
		back = cam.global_transform.basis.z
	back.y = 0.0
	back = back.normalized() if back.length() > 0.01 else Vector3.BACK
	_place(target.global_position + back * respawn_distance)


## Verilen x/z noktasında zemini bulup koruyucuyu oraya koyar.
func _place(pos: Vector3) -> void:
	var space := get_world_3d().direct_space_state
	var from := Vector3(pos.x, target.global_position.y + 4.0, pos.z)
	var to := Vector3(pos.x, target.global_position.y - 20.0, pos.z)
	var query := PhysicsRayQueryParameters3D.create(from, to, 1, [target.get_rid()])
	var hit := space.intersect_ray(query)
	if hit.is_empty():
		pos.y = target.global_position.y
	else:
		pos.y = hit.position.y + 0.1
	global_position = pos
	velocity = Vector3.ZERO


func _build_placeholder() -> void:
	var body := MeshInstance3D.new()
	var capsule := CapsuleMesh.new()
	capsule.height = height
	capsule.radius = 0.45
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.03, 0.025, 0.025)
	mat.roughness = 1.0
	capsule.material = mat
	body.mesh = capsule
	body.position.y = height / 2.0
	add_child(body)

	# Parlayan kırmızı gözler (önü -Z)
	var eye_mat := StandardMaterial3D.new()
	eye_mat.albedo_color = Color(1.0, 0.1, 0.05)
	eye_mat.emission_enabled = true
	eye_mat.emission = Color(1.0, 0.1, 0.05)
	eye_mat.emission_energy_multiplier = 4.0
	for x in [-0.15, 0.15]:
		var eye := MeshInstance3D.new()
		var sphere := SphereMesh.new()
		sphere.radius = 0.06
		sphere.height = 0.12
		sphere.material = eye_mat
		eye.mesh = sphere
		eye.position = Vector3(x, height - 0.5, -0.38)
		add_child(eye)
