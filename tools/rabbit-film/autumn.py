def autumn(mat):
    for tex in [n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and "diff" in n.image.name]:
        recolor(mat.node_tree, tex)
    # The asset's own leaf group tints toward summer green in places; tint those toward amber instead
    for g in [n for n in mat.node_tree.nodes if n.type == "GROUP"]:
        for n in g.node_tree.nodes:
            if n.type == "MIX" and n.data_type == "RGBA" and not n.inputs["B"].is_linked:
                n.inputs["B"].default_value = (0.55, 0.26, 0.05, 1)
        if "Saturation" in g.inputs:
            g.inputs["Saturation"].default_value = 1.25


# Feeds one leaf texture's color through the autumn ramp wherever it was used
def recolor(nt, tex):
    links = [(l.to_node, l.to_socket) for l in nt.links if l.from_node == tex and l.from_socket.name == "Color"]
    bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(tex.outputs["Color"], bw.inputs[0])
    info = nt.nodes.new("ShaderNodeObjectInfo")
    hue = nt.nodes.new("ShaderNodeValToRGB")
    cr = hue.color_ramp
    stops = [(0.0, (0.5, 0.06, 0.02)), (0.3, (0.72, 0.2, 0.03)), (0.55, (0.86, 0.45, 0.05)), (0.78, (0.9, 0.66, 0.12)), (1.0, (0.45, 0.42, 0.1))]
    cr.elements[0].position, cr.elements[0].color = stops[0][0], (*stops[0][1], 1)
    cr.elements[1].position, cr.elements[1].color = stops[1][0], (*stops[1][1], 1)
    for p, c in stops[2:]:
        e = cr.elements.new(p); e.color = (*c, 1)
    nt.links.new(info.outputs["Random"], hue.inputs["Fac"])
    shade = nt.nodes.new("ShaderNodeMix"); shade.data_type = "RGBA"; shade.blend_type = "MULTIPLY"
    shade.inputs["Factor"].default_value = 1.0
    gain = nt.nodes.new("ShaderNodeMath"); gain.operation = "MULTIPLY"; gain.inputs[1].default_value = 3.2
    nt.links.new(bw.outputs[0], gain.inputs[0])
    nt.links.new(hue.outputs["Color"], shade.inputs["A"])
    comb = nt.nodes.new("ShaderNodeCombineColor")
    for k in ("Red", "Green", "Blue"):
        nt.links.new(gain.outputs[0], comb.inputs[k])
    nt.links.new(comb.outputs[0], shade.inputs["B"])
    # A few trees keep some summer: mix back toward the original color where the random value is high
    keep = nt.nodes.new("ShaderNodeMapRange"); keep.inputs["From Min"].default_value = 0.88; keep.inputs["From Max"].default_value = 1.0
    keep.inputs["To Max"].default_value = 0.6
    nt.links.new(info.outputs["Random"], keep.inputs["Value"])
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
    nt.links.new(keep.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(shade.outputs["Result"], mix.inputs["A"]); nt.links.new(tex.outputs["Color"], mix.inputs["B"])
    for node, sock in links:
        nt.links.new(mix.outputs["Result"], sock)


