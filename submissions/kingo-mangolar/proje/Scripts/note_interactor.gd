extends Node
## Crosshair'in (ekran ortası) baktığı kağıdı bulur, "[E] İncele" gösterir,
## E'ye basınca okuma ekranını açar / kapatır.
## Bunu elle eklemene gerek yok: sahnedeki ilk kağıt (note_paper.gd) bunu kendisi kurar.
## Okurken oyuncu hareket etmez ve etrafa bakmaz.

## Kağıdı kaç metreden okuyabilirsin.
@export var reach: float = 2.5
@export var prompt_font_size: int = 30
@export var title_font_size: int = 46
@export var body_font_size: int = 34

const ACTION := "interact_note"

var _hover: Node = null
var _reading: bool = false
var _player: Node = null

var _prompt: Label
var _read_root: Control
var _title_label: Label
var _body_label: Label


func _ready() -> void:
	add_to_group("note_interactor")
	# E tuşunu kodla tanımlar, project.godot'a dokunmaz.
	if not InputMap.has_action(ACTION):
		InputMap.add_action(ACTION)
		var ev := InputEventKey.new()
		ev.physical_keycode = KEY_E
		InputMap.action_add_event(ACTION, ev)
	_build_ui()


func _exit_tree() -> void:
	if _reading:
		_set_player_active(true)


func _physics_process(_delta: float) -> void:
	if _reading:
		return
	var note := _find_note_in_view()
	if note != _hover:
		if is_instance_valid(_hover):
			_hover.call("set_highlight", false)
		_hover = note
		if _hover:
			_hover.call("set_highlight", true)
	_prompt.visible = _hover != null


func _unhandled_input(event: InputEvent) -> void:
	if not event.is_action_pressed(ACTION):
		return
	if _reading:
		_close()
		get_viewport().set_input_as_handled()
	elif is_instance_valid(_hover) and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		_open(_hover)
		get_viewport().set_input_as_handled()


func _find_note_in_view() -> Node:
	var cam := get_viewport().get_camera_3d()
	if cam == null:
		return null
	_player = _find_body(cam)
	var from := cam.global_position
	var to := from - cam.global_transform.basis.z * reach
	var query := PhysicsRayQueryParameters3D.create(from, to)
	if _player is CollisionObject3D:
		query.exclude = [(_player as CollisionObject3D).get_rid()]
	var hit := cam.get_world_3d().direct_space_state.intersect_ray(query)
	if hit.is_empty():
		return null
	var collider: Object = hit.get("collider")
	if collider is Node and (collider as Node).is_in_group("note_paper"):
		return collider as Node
	return null


func _find_body(cam: Node) -> Node:
	var n: Node = cam.get_parent()
	while n:
		if n is CharacterBody3D:
			return n
		n = n.get_parent()
	return null


# ------------------------------------------------------------ OKUMA

func _open(note: Node) -> void:
	_reading = true
	_prompt.visible = false
	note.call("set_highlight", false)
	_title_label.text = str(note.get("note_title"))
	_body_label.text = str(note.get("note_text"))
	_set_player_active(false)
	_read_root.modulate.a = 0.0
	_read_root.visible = true
	create_tween().tween_property(_read_root, "modulate:a", 1.0, 0.2)


func _close() -> void:
	_reading = false
	_read_root.visible = false
	_set_player_active(true)


func _set_player_active(active: bool) -> void:
	if not is_instance_valid(_player):
		return
	if not active and "velocity" in _player:
		_player.set("velocity", Vector3.ZERO)
	_player.set_physics_process(active)
	_player.set_process_unhandled_input(active)


# --------------------------------------------------------------- UI

func _make_label(text: String, size: int, color: Color = Color.WHITE) -> Label:
	var l := Label.new()
	l.text = text
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l


func _build_ui() -> void:
	# "[E] İncele" yazısı: crosshair'in hemen altı.
	var prompt_layer := CanvasLayer.new()
	prompt_layer.name = "NotePromptLayer"
	prompt_layer.layer = 14
	add_child(prompt_layer)

	_prompt = _make_label("[E]  İncele", prompt_font_size)
	_prompt.add_theme_color_override("font_outline_color", Color.BLACK)
	_prompt.add_theme_constant_override("outline_size", 6)
	_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_prompt.anchor_left = 0.5
	_prompt.anchor_right = 0.5
	_prompt.anchor_top = 0.5
	_prompt.anchor_bottom = 0.5
	_prompt.offset_left = -200.0
	_prompt.offset_right = 200.0
	_prompt.offset_top = 40.0
	_prompt.offset_bottom = 90.0
	_prompt.visible = false
	prompt_layer.add_child(_prompt)

	# Okuma ekranı (filtrenin üstünde, yazı net kalsın diye).
	var read_layer := CanvasLayer.new()
	read_layer.name = "NoteReadLayer"
	read_layer.layer = 20
	add_child(read_layer)

	_read_root = Control.new()
	_read_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_read_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_read_root.visible = false
	read_layer.add_child(_read_root)

	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.65)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	_read_root.add_child(dim)

	var center := CenterContainer.new()
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_read_root.add_child(center)

	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.92, 0.86, 0.7)
	style.border_color = Color(0.35, 0.24, 0.12)
	style.set_border_width_all(4)
	style.set_corner_radius_all(4)
	style.content_margin_left = 56
	style.content_margin_right = 56
	style.content_margin_top = 44
	style.content_margin_bottom = 36

	var panel := PanelContainer.new()
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.custom_minimum_size = Vector2(820, 0)
	panel.add_theme_stylebox_override("panel", style)
	center.add_child(panel)

	var box := VBoxContainer.new()
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_theme_constant_override("separation", 22)
	panel.add_child(box)

	var ink := Color(0.16, 0.1, 0.05)
	_title_label = _make_label("", title_font_size, ink)
	_title_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_title_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_title_label)

	_body_label = _make_label("", body_font_size, ink)
	_body_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_body_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	box.add_child(_body_label)

	var hint := _make_label("[E]  Kapat", 24, Color(0.4, 0.3, 0.2))
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	box.add_child(hint)
