extends Control

const GOVDE := [Vector2(8, 40), Vector2(52, 40), Vector2(52, 56), Vector2(8, 56)]
const BAS := [Vector2(52, 36), Vector2(72, 28), Vector2(72, 68), Vector2(52, 60)]

func _ready() -> void:
	custom_minimum_size = Vector2(100, 96)
	add_to_group("fener_ikon")

func fener_durumu(acik: bool) -> void:
	self_modulate = Color(1, 1, 1, 1.0) if acik else Color(1, 1, 1, 0.2)

func _kontur(renk: Color, kalinlik: float) -> void:
	draw_polyline(PackedVector2Array(GOVDE + [GOVDE[0]]), renk, kalinlik, true)
	draw_polyline(PackedVector2Array(BAS + [BAS[0]]), renk, kalinlik, true)
	draw_line(Vector2(80, 48), Vector2(96, 48), renk, kalinlik, true)
	draw_line(Vector2(78, 38), Vector2(92, 30), renk, kalinlik, true)
	draw_line(Vector2(78, 58), Vector2(92, 66), renk, kalinlik, true)

func _draw() -> void:
	for i in range(10):
		var t := float(i) / 9.0
		var kalinlik := lerpf(14.0, 2.0, t)
		var alfa := lerpf(0.02, 0.18, t)
		_kontur(Color(1, 1, 1, alfa), kalinlik)
	draw_colored_polygon(PackedVector2Array(GOVDE), Color.WHITE)
	draw_colored_polygon(PackedVector2Array(BAS), Color.WHITE)
	_kontur(Color.WHITE, 2.0)
