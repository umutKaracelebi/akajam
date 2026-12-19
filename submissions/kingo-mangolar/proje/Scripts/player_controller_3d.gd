extends CharacterBody3D
## Birinci şahıs 3D oyuncu kontrolcüsü.
## WASD (move_up / move_down / move_left / move_right) ile yürür,
## fare ile etrafa bakar, Shift ile koşar, ESC fareyi serbest bırakır.
## Yürürken kamera ve fener hafifçe sağa-sola / aşağı-yukarı sallanır.

## Yürürken her adımda (kameranın en alçak noktasında) gönderilir.
signal footstep
## Yüksekten düşüp yere inince gönderilir.
signal landed

@export var walk_speed: float = 4.0
@export var sprint_speed: float = 6.5
@export var acceleration: float = 30.0
@export var gravity: float = 20.0
@export var jump_velocity: float = 7.0
@export var mouse_sensitivity: float = 0.002
@export var max_look_angle: float = 80.0

@export_group("Yürüme Sallanması")
@export var bob_enabled: bool = true
## Adım hızı. Büyütürsen daha sık sallanır.
@export var bob_frequency: float = 1.6
## Kameranın sağ-sol sallanma miktarı (metre).
@export var bob_amount_x: float = 0.03
## Kameranın aşağı-yukarı sallanma miktarı (metre).
@export var bob_amount_y: float = 0.04
## Fenerin kameraya ek olarak sağ-sol sallanma miktarı (metre).
@export var flashlight_bob_x: float = 0.015
## Fenerin kameraya ek olarak aşağı-yukarı sallanma miktarı (metre).
@export var flashlight_bob_y: float = 0.02
## Fenerin kameradan ne kadar geriden geldiği (0 = aynı anda, büyük = daha geç).
@export var flashlight_lag: float = 0.6
## Durunca eski konuma dönme hızı.
@export var bob_smoothing: float = 10.0

@onready var head: Node3D = $Head
@onready var camera: Camera3D = $Head/Camera3D

var _bob_time: float = 0.0
var _camera_base_position: Vector3
var _flashlight: Node3D
var _flashlight_base_position: Vector3
var _was_moving: bool = false
var _last_step_index: int = 0

## Kamera sallanmasının en alçak noktası (sin(2t) = -1 olduğu faz).
const STEP_PHASE: float = 3.0 * PI / 4.0
## Bu hızdan hızlı düşüp inince "landed" sinyali gider.
const LANDING_MIN_FALL_SPEED: float = 3.0


func _ready() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	camera.make_current()

	_camera_base_position = camera.position
	_flashlight = camera.get_node_or_null("Flaslight") as Node3D
	if _flashlight:
		_flashlight_base_position = _flashlight.position


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		return

	if event is InputEventMouseButton and event.pressed \
			and event.button_index == MOUSE_BUTTON_LEFT:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		return

	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		rotate_y(-event.screen_relative.x * mouse_sensitivity)
		head.rotate_x(-event.screen_relative.y * mouse_sensitivity)
		head.rotation.x = clampf(
			head.rotation.x,
			-deg_to_rad(max_look_angle),
			deg_to_rad(max_look_angle)
		)


func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y -= gravity * delta
	else:
		velocity.y = 0.0
		if Input.is_action_just_pressed("jump"):
			velocity.y = jump_velocity

	var input_dir := Input.get_vector("move_left", "move_right", "move_up", "move_down")
	var direction := (global_transform.basis * Vector3(input_dir.x, 0.0, input_dir.y)).normalized()

	var target_speed := sprint_speed if Input.is_physical_key_pressed(KEY_SHIFT) else walk_speed

	velocity.x = move_toward(velocity.x, direction.x * target_speed, acceleration * delta)
	velocity.z = move_toward(velocity.z, direction.z * target_speed, acceleration * delta)

	var fall_speed := -velocity.y
	var was_on_floor := is_on_floor()
	move_and_slide()
	if is_on_floor() and not was_on_floor and fall_speed > LANDING_MIN_FALL_SPEED:
		landed.emit()
	_update_bob(delta)


func _update_bob(delta: float) -> void:
	var horizontal_speed := Vector2(velocity.x, velocity.z).length()
	var is_moving := is_on_floor() and horizontal_speed > 0.1
	var is_walking := bob_enabled and is_moving

	var camera_offset := Vector3.ZERO
	var flashlight_offset := Vector3.ZERO

	if is_moving:
		# Hız arttıkça (koşunca) adım hızı da artar.
		_bob_time += delta * horizontal_speed * bob_frequency

		# Yürümeye başlayınca hemen, sonra her sallanma çukurunda bir adım sesi.
		var step_index := floori((_bob_time - STEP_PHASE) / PI)
		if not _was_moving or step_index != _last_step_index:
			footstep.emit()
		_last_step_index = step_index
	_was_moving = is_moving

	if is_walking:
		camera_offset = Vector3(
			cos(_bob_time) * bob_amount_x,
			sin(_bob_time * 2.0) * bob_amount_y,
			0.0
		)
		flashlight_offset = Vector3(
			cos(_bob_time - flashlight_lag) * flashlight_bob_x,
			sin((_bob_time - flashlight_lag) * 2.0) * flashlight_bob_y,
			0.0
		)

	# Yumuşak geçiş: dururken sıfır konuma geri döner.
	var weight := 1.0 - exp(-bob_smoothing * delta)
	camera.position = camera.position.lerp(_camera_base_position + camera_offset, weight)

	if _flashlight:
		_flashlight.position = _flashlight.position.lerp(
			_flashlight_base_position + flashlight_offset, weight
		)
