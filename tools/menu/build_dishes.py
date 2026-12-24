# Blender: prepare layered burgers for AR and render the menu pictures.
#   blender -b -P tools/menu/build_dishes.py -- <repo root> [models] [renders] [dish id ...]
# models : <src>.glb -> <out>.glb (plain glTF, Scene Viewer) + <out>.usdz (iPhone Quick Look), true size in metres
# renders: menu/img/<dish>.png, transparent, from the same model the customer places on the table
import bpy, os, sys, math
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
root, do = args[0], [a for a in args[1:] if a in ('models', 'renders')] or ['models', 'renders']
only = [a for a in args[1:] if a not in ('models', 'renders')]   # optional dish ids, so dishes can be built in parallel
M = os.path.join(root, 'models')
DISHES = {  # out: (source glb, target width in metres or None = keep, camera yaw deg)
    'burger15': ('burger15', None, 0),
    'brioche-double': ('jutsu-burger', None, 20),
    'classic': ('burger', 0.115, 20),
}

def find(src):
    # Quick Look only reads JPG/PNG textures, so WebP sources are first converted into tools/menu/src:
    #   npx @gltf-transform/cli resize in.glb a.glb --width 1024 --height 1024
    #   npx @gltf-transform/cli jpeg a.glb tools/menu/src/<src>.glb --formats "*"
    conv = os.path.join(root, 'tools', 'menu', 'src', src + '.glb')
    return conv if os.path.exists(conv) else os.path.join(M, src + '.glb')

def smooth_sauce(o):
    # The source mayo is a fan of thin triangles that shades like a sunburst: replace it with a soft, wavy puddle.
    pts = [o.matrix_world @ v.co for v in o.data.vertices]
    lo = Vector(min(p[i] for p in pts) for i in range(3)); hi = Vector(max(p[i] for p in pts) for i in range(3))
    c, r, t = (lo + hi) / 2, min(hi.x - lo.x, hi.y - lo.y) / 2, hi.z - lo.z
    R, S = 14, 96
    vs, fs = [(c.x, c.y, lo.z + t)], []
    for i in range(1, R + 1):
        f = i / R
        for j in range(S):
            a = 2 * math.pi * j / S
            edge = r * (1 + 0.035 * math.sin(3 * a + 1) + 0.03 * math.sin(7 * a) + 0.015 * math.sin(13 * a + 2))
            z = lo.z + t * math.sqrt(max(0, 1 - f ** 6)) * (0.9 + 0.1 * math.cos(9 * f + 2 * a))
            vs.append((c.x + math.cos(a) * edge * f, c.y + math.sin(a) * edge * f, z))
    for j in range(S):
        fs.append((0, 1 + j, 1 + (j + 1) % S))
        for i in range(R - 1):
            a, b = 1 + i * S, 1 + (i + 1) * S
            fs.append((a + j, b + j, b + (j + 1) % S, a + (j + 1) % S))
    me = bpy.data.meshes.new('mayo'); inv = o.matrix_world.inverted()
    me.from_pydata([inv @ Vector(v) for v in vs], [], fs)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(o.data.materials[0]); o.data = me

def bounds():
    pts = [o.matrix_world @ v.co for o in bpy.context.scene.objects if o.type == 'MESH' for v in o.data.vertices]
    lo = Vector(min(p[i] for p in pts) for i in range(3)); hi = Vector(max(p[i] for p in pts) for i in range(3))
    return lo, hi

for out, (src, width, yaw) in DISHES.items():
    if only and out not in only: continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=find(src))
    bpy.context.view_layer.update()
    for o in list(bpy.context.scene.objects):
        if o.name == 'SAUCE_mayo': smooth_sauce(o)
    bpy.context.view_layer.update()
    lo, hi = bounds()
    k = width / max(hi.x - lo.x, hi.y - lo.y) if width else 1.0
    c = (lo + hi) / 2
    for o in [o for o in bpy.context.scene.objects if o.parent is None]:
        o.location = (o.location - Vector((c.x, c.y, lo.z))) * k
        o.scale = o.scale * k
    bpy.context.view_layer.update()
    lo, hi = bounds()
    tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects if o.type == 'MESH' for p in o.data.polygons)
    print(f'SIZE {out} w={100*(hi.x-lo.x):.1f} d={100*(hi.y-lo.y):.1f} h={100*(hi.z-lo.z):.1f} cm  src_scale={k:.4f} tris={tris} minz={lo.z:.5f}')
    if 'models' in do and out != src:
        if tris > 100000:      # normal maps carry the fine detail; phones download and draw half the triangles
            for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and len(o.data.polygons) > 5000]:
                m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = 80000 / tris
        bpy.ops.export_scene.gltf(filepath=os.path.join(M, out + '.glb'), export_format='GLB', export_normals=True,
            export_texcoords=True, export_image_format='JPEG', export_jpeg_quality=90, export_yup=True, export_apply=True)
        bpy.ops.file.pack_all()
        bpy.ops.wm.usd_export(filepath=os.path.join(M, out + '.usdz'), convert_orientation=True,
            export_global_forward_selection='NEGATIVE_Z', export_global_up_selection='Y', export_normals=True,
            export_textures_mode='NEW', generate_preview_surface=True, generate_materialx_network=False,
            export_custom_properties=False)
    if 'renders' in do:
        s = bpy.context.scene
        s.render.engine = 'CYCLES'
        p = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA'):
            try:
                p.compute_device_type = t; p.get_devices()
                for d in p.devices: d.use = d.type != 'CPU'
                s.cycles.device = 'GPU'; break
            except TypeError: pass
        s.cycles.samples = 256; s.cycles.use_denoising = True
        s.render.film_transparent = True
        s.view_settings.view_transform = 'Standard'
        s.render.resolution_x, s.render.resolution_y = 1200, 1000
        s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
        w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
        bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
        bg.inputs[0].default_value = (1, 0.96, 0.9, 1); bg.inputs[1].default_value = 0.45
        size = max(hi.x - lo.x, hi.y - lo.y); mid = Vector((0, 0, (hi.z - lo.z) / 2))
        def area(name, pos, e, sz, col):
            l = bpy.data.lights.new(name, 'AREA'); l.energy = e; l.size = sz; l.color = col
            o = bpy.data.objects.new(name, l); s.collection.objects.link(o)
            o.location = pos; o.rotation_euler = (mid - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
        area('key', (-0.28, -0.30, 0.38), 2.6, 0.22, (1, 0.93, 0.82))
        area('fill', (0.40, -0.30, 0.15), 0.8, 0.35, (1, 0.97, 0.93))
        area('rim', (0.18, 0.40, 0.32), 2.2, 0.15, (1, 0.9, 0.75))
        bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, 0))
        bpy.context.object.is_shadow_catcher = True
        cam = bpy.data.cameras.new('c'); cam.lens = 85
        co = bpy.data.objects.new('c', cam); s.collection.objects.link(co); s.camera = co
        a, dist = math.radians(yaw), size * 3.35
        el = math.radians(9)
        co.location = mid + Vector((math.sin(a) * math.cos(el), -math.cos(a) * math.cos(el), math.sin(el))) * dist
        co.rotation_euler = (mid - co.location).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = os.path.join(root, 'menu', 'img', out + '.png')
        bpy.ops.render.render(write_still=True)
print('ALL DONE')
