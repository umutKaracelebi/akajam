extends VehicleBody3D

@export var max_engine_force := 1800.0
@export var max_brake := 30.0
@export var max_steer := 0.45
@export var steer_speed := 3.0

func _physics_process(delta: float) -> void:
	var steer_input := Input.get_axis("ui_right", "ui_left")
	steering = move_toward(steering, steer_input * max_steer, steer_speed * delta)

	var throttle := Input.get_axis("ui_down", "ui_up")
	engine_force = throttle * max_engine_force
	# Araba geri gidiyorsa üstteki satırı şöyle değiştir: engine_force = -throttle * max_engine_force

	brake = max_brake if Input.is_key_pressed(KEY_SPACE) else 0.0
