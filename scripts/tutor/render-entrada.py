# Clip PROVISIONAL de la entrada del tutor (spec «Recomendaciones del tutor», ticket 27).
# Anima por transformaciones el modelo propio del ticket 10 (sin rig: sus piezas cuelgan de un empty raíz y el brazo derecho de un
# pivote en el hombro): entra deslizándose desde la izquierda del encuadre, saluda con la mano y se queda en la pose de reposo,
# que es exactamente la de `public/tutor/profesor-cuerpo.png` (misma cámara), de modo que al acabar el clip la imagen fija
# ocupa su sitio sin salto. Cuando exista el asset final (ticket 26) sustituye a `public/tutor/profesor-entrada.webm`.
#
# Uso (render barato: 600x800 (la resolución del fijo), 16 muestras, 2 s a 24 fps; ffmpeg en el PATH):
#   blender --background --python scripts/tutor/render-entrada.py -- [profesor.blend] [salida.webm]
# Por defecto: el modelo de `.scratch/agente-proactivo/prototipos/blender/profesor.blend` y `public/tutor/profesor-entrada.webm`.
import bpy, math, os, shutil, subprocess, sys, tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODELO = args[0] if len(args) > 0 else os.path.join(RAIZ, ".scratch", "agente-proactivo", "prototipos", "blender", "profesor.blend")
SALIDA = args[1] if len(args) > 1 else os.path.join(RAIZ, "public", "tutor", "profesor-entrada.webm")
FPS, FRAMES, ANCHO, ALTO = 24, 48, 600, 800

bpy.ops.wm.open_mainfile(filepath=MODELO)
scn = bpy.context.scene
scn.render.fps = FPS
scn.frame_start, scn.frame_end = 1, FRAMES

# ---------- jerarquía: raíz (entrada) > pivote del hombro derecho (saludo) > piezas del brazo ----------
raiz = bpy.data.objects.new("personaje", None); scn.collection.objects.link(raiz)
hombro_loc = bpy.data.objects["hombro1"].location.copy()
pivote = bpy.data.objects.new("pivote-hombro", None); scn.collection.objects.link(pivote)
pivote.location = hombro_loc

def colgar(hijo, padre):
    bpy.context.view_layer.update()  # sin esto `matrix_world` de lo recién creado sigue siendo la identidad
    hijo.parent = padre
    hijo.matrix_parent_inverse = padre.matrix_world.inverted()

ES_BRAZO = {"hombro1", "manga1", "antebrazo1", "mano1"}
for o in list(scn.objects):
    if o.type in {'LIGHT', 'CAMERA'} or o in (raiz, pivote) or o.name == "objetivo":
        continue
    # el puño del brazo derecho es un toro suelto: a la derecha del cuerpo y por debajo de los hombros
    brazo = o.name in ES_BRAZO or (o.name.startswith("Torus") and o.location.x > 0.2 and o.location.z < 1.3)
    if brazo:
        colgar(o, pivote)
    else:
        colgar(o, raiz)
colgar(pivote, raiz)

# ---------- la cámara del fijo (profesor-cuerpo.png) ----------
cam = scn.camera
cam.location = (1.3, -4.0, 1.05)
bpy.data.objects["objetivo"].location = (0, 0, 0.9)

# ---------- animación ----------
def clave(o, rueda, valor, frame):
    setattr(o, rueda, valor); o.keyframe_insert(rueda, frame=frame)

# entrada: desde la izquierda del encuadre (fuera, parcialmente) hasta su sitio, frenando al llegar, con un pequeño rebote
for f, x in [(1, -1.6), (13, 0.0), (16, 0.04), (19, 0.0)]:
    clave(raiz, "location", (x, 0, 0), f)
# un pasito al andar: sube y baja mientras entra
for f, z in [(1, 0.0), (4, 0.05), (7, 0.0), (10, 0.05), (13, 0.0)]:
    raiz.location = (raiz.location.x, 0, z)
    raiz.keyframe_insert("location", index=2, frame=f)
# saludo: levanta el brazo derecho (hacia fuera y arriba), lo agita una sola vez y lo baja. Con margen: al pasar por la horizontal el
# brazo se adelanta hacia la cámara (giro en X) y su mano no llega a rozar el borde del encuadre; en la pose alta, tampoco.
# (fotograma, giro en X, giro en Y), en grados
for f, ax, ay in [(1, 0, 0), (18, 0, 0), (20, -55, -60), (23, -55, -100), (26, -30, -128), (29, 0, -126), (32, 0, -134), (35, 0, -126), (37, -30, -128), (40, -55, -100), (43, -55, -60), (45, 0, 0), (48, 0, 0)]:
    clave(pivote, "rotation_euler", (math.radians(ax), math.radians(ay), 0), f)

# ---------- render ----------
scn.render.resolution_x, scn.render.resolution_y, scn.render.resolution_percentage = ANCHO, ALTO, 100
for motor in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
    try: scn.render.engine = motor; break
    except TypeError: pass
try: scn.eevee.taa_render_samples = 16
except AttributeError: pass
scn.render.film_transparent = True
scn.render.image_settings.file_format = 'PNG'; scn.render.image_settings.color_mode = 'RGBA'
scn.view_settings.view_transform = 'Standard'

tmp = tempfile.mkdtemp(prefix="tutor-entrada-")
scn.render.filepath = os.path.join(tmp, "f_")
bpy.ops.render.render(animation=True)

# WebM VP9 con transparencia (yuva420p); sin audio, una pasada, calidad suficiente para 600x800.
os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", os.path.join(tmp, "f_%04d.png"),
                "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "0", "-crf", "38", "-an", SALIDA], check=True)
shutil.rmtree(tmp, ignore_errors=True)
print("LISTO", SALIDA, os.path.getsize(SALIDA), "bytes", scn.render.engine)
