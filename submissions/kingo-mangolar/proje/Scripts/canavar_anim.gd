extends Node3D
## Canavar modelindeki koşu animasyonunu başlatır ve döngüye alır.
## old_guardian_chaser.gd modeli sahneye eklediğinde kendiliğinden çalışır.

@export var animation_name := "kosu-loop"
@export var anim_speed := 1.0


func _ready() -> void:
	var players := find_children("*", "AnimationPlayer", true, false)
	if players.is_empty():
		push_warning("canavar_anim: AnimationPlayer bulunamadı")
		return

	var ap := players[0] as AnimationPlayer
	var anim_name := animation_name
	if not ap.has_animation(anim_name):
		# Adı tutmuyorsa RESET dışındaki ilk animasyonu al
		anim_name = ""
		for n in ap.get_animation_list():
			if n != &"RESET":
				anim_name = n
				break
	if anim_name == "":
		push_warning("canavar_anim: oynatılacak animasyon yok")
		return

	ap.get_animation(anim_name).loop_mode = Animation.LOOP_LINEAR
	ap.speed_scale = anim_speed
	ap.play(anim_name)
