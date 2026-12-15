# Blender: burger14.glb (scan) -> burger15.glb + burger15.usdz with smooth vertex normals.
# Geometry and texture are the original photo scan; nothing is regenerated.
import bpy, os, sys
root = sys.argv[sys.argv.index('--') + 1]
src = os.path.join(root, 'models', 'burger14.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.context.scene.objects if x.type == 'MESH')
o.name = 'Burger'
me = o.data
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
me.update()
mat = me.materials[0]
mat.use_backface_culling = False
sh = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
sh.inputs['Roughness'].default_value = 0.68   # bun and patty: satin, not plastic
sh.inputs['Metallic'].default_value = 0.0
for k in ('Specular IOR Level', 'Specular'):
    if k in sh.inputs: sh.inputs[k].default_value = 0.35
bb = [o.matrix_world @ v.co for v in me.vertices]
xs, ys, zs = zip(*[(v.x, v.y, v.z) for v in bb])
print('SIZE_CM', round((max(xs)-min(xs))*100, 2), round((max(ys)-min(ys))*100, 2), round((max(zs)-min(zs))*100, 2), 'minz', min(zs))
out = os.path.join(root, 'models')
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'burger15.glb'), export_format='GLB',
    export_normals=True, export_texcoords=True, export_image_format='JPEG', export_jpeg_quality=92,
    export_yup=True, use_selection=False)
bpy.ops.file.pack_all()
bpy.ops.wm.usd_export(filepath=os.path.join(out, 'burger15.usdz'), convert_orientation=True,
    export_global_forward_selection='NEGATIVE_Z', export_global_up_selection='Y',
    export_normals=True, export_textures_mode='NEW', generate_preview_surface=True,
    generate_materialx_network=False, export_custom_properties=False)
print('DONE')
