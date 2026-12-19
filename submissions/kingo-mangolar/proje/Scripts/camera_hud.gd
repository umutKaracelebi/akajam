extends CanvasLayer
## Kamera kaydı ekranı: yanıp sönen REC noktası, süre sayacı ve batarya.

## Batarya kaç dakikada tamamen biter.
@export var battery_minutes: float = 20.0
## REC noktası kaç saniyede bir yanıp söner (yarım periyot).
@export var blink_interval: float = 0.8
## Batarya bu seviyenin altına düşünce kırmızı olur ve yanıp söner (0-1).
@export_range(0.0, 1.0, 0.01) var low_battery_level: float = 0.25

@onready var _rec_dot: Control = $Root/TopLeft/RecDot
@onready var _time_label: Label = $Root/TimeLabel
@onready var _percent_label: Label = $Root/PercentLabel
@onready var _battery: Control = $Root/Battery
@onready var _segments: Array = [
	$Root/Battery/Seg1,
	$Root/Battery/Seg2,
	$Root/Battery/Seg3,
	$Root/Battery/Seg4,
]

var _elapsed: float = 0.0


func _process(delta: float) -> void:
	_elapsed += delta

	# REC noktası yanıp söner.
	var blink_on := fmod(_elapsed, blink_interval * 2.0) < blink_interval
	_rec_dot.visible = blink_on

	# Süre sayacı (SS:DD:SN).
	var total_seconds := int(_elapsed)
	var hours := floori(total_seconds / 3600.0)
	var minutes := floori((total_seconds % 3600) / 60.0)
	var seconds := total_seconds % 60
	_time_label.text = "%02d:%02d:%02d" % [hours, minutes, seconds]

	# Batarya yavaş yavaş azalır.
	var level := clampf(1.0 - _elapsed / (battery_minutes * 60.0), 0.0, 1.0)
	_percent_label.text = "%d%%" % ceili(level * 100.0)

	var lit_segments := ceili(level * _segments.size())
	var is_low := level <= low_battery_level
	var segment_color := Color(1.0, 0.15, 0.15) if is_low else Color(1.0, 1.0, 1.0)
	for i in _segments.size():
		var segment: ColorRect = _segments[i]
		segment.visible = i < lit_segments
		segment.color = segment_color

	# Batarya azaldıysa tüm batarya simgesi yanıp söner.
	_battery.visible = blink_on or not is_low
