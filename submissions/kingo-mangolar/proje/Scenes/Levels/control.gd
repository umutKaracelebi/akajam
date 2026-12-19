
extends Control

## Crosshair: ortada küçük beyaz bir kare.
@export var square_size: float = 4.0

func _ready():
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	queue_redraw()

func _notification(what):
	if what == NOTIFICATION_RESIZED:
		queue_redraw()

func _draw():
	var center = (size / 2.0).round()
	var half = Vector2(square_size, square_size) / 2.0
	draw_rect(Rect2(center - half, Vector2(square_size, square_size)), Color.WHITE, true)
