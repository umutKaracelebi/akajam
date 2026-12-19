extends AudioStreamPlayer
## Oyun sırasında çalan arka plan müziği (karanlık orman ambiyansı).
## Game3D sahnesine eklidir: oyun başlayınca yavaşça açılır, sürekli döner.
## Ses seviyesi ayarlar menüsündeki "Music" slider'ına bağlıdır.

## Müziğin hedef ses seviyesi (dB). Daha kısık için -18, daha yüksek için -6 dene.
@export var target_volume_db: float = -12.0
## Oyun başlarken müziğin kaç saniyede açılacağı.
@export var fade_in_time: float = 4.0

@export_group("Kovalama Müziği")
## Eski koruyucu kovalarken çalan müzik.
@export var chase_music: AudioStream = preload("res://Assets/Audio/chase_music.mp3")
@export var chase_volume_db: float = -8.0
## Kovalama müziğinin kaç saniyede yükseleceği.
@export var chase_fade_in_time: float = 8.0
## Arabayla kaçarken müziğin kaç saniyede kısılacağı.
@export var chase_fade_out_time: float = 7.0

var _forest_music: AudioStream
var _tween: Tween


func _ready() -> void:
	# Duraklatma menüsünde de müzik çalmaya devam etsin.
	process_mode = Node.PROCESS_MODE_ALWAYS

	_forest_music = stream
	_switch_to(_forest_music, target_volume_db, fade_in_time, -60.0)


## Kovalama başlayınca orman müziğinin yerine geçer.
func play_chase() -> void:
	_switch_to(chase_music, chase_volume_db, chase_fade_in_time, -30.0)


## Kovalama bitince orman müziğine döner.
func play_forest() -> void:
	_switch_to(_forest_music, target_volume_db, 2.0, -30.0)


## Arabaya binince çalan müzik yavaşça kısılıp susar.
func fade_out() -> void:
	if _tween:
		_tween.kill()
	_tween = create_tween()
	_tween.tween_property(self, "volume_db", -60.0, chase_fade_out_time)
	_tween.tween_callback(stop)


func _switch_to(music: AudioStream, to_db: float, fade: float, from_db: float) -> void:
	# Parça bitince başa sarsın.
	if music is AudioStreamMP3:
		(music as AudioStreamMP3).loop = true

	if _tween:
		_tween.kill()
	stream = music
	volume_db = from_db
	play()
	_tween = create_tween()
	_tween.tween_property(self, "volume_db", to_db, fade)
