"""Grad-CAM heatmaps for the X-ray model (Selvaraju et al., 2017).

For a chosen disease, Grad-CAM weights each feature map of the last
convolutional block by how strongly it raises that disease's logit, sums them,
and keeps the positive part. The result is a coarse (7x7 for 224px input)
map of the regions that pushed the score UP, upsampled over the X-ray.

Limits to state when presenting it: it shows WHERE the model looked, not WHY;
it is low resolution; and it can highlight non-anatomical cues (text markers,
tubes), which is itself useful for spotting shortcut learning.
"""

import base64
from io import BytesIO

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

try:
    from matplotlib import colormaps
    _CMAP = colormaps["jet"]
except Exception:  # matplotlib missing: simple blue->red fallback
    _CMAP = None


class GradCAM:
    def __init__(self, model, target_layer):
        self.model = model
        self.activations = None
        self.gradients = None
        target_layer.register_forward_hook(self._forward_hook)

    def _forward_hook(self, module, inputs, output):
        self.activations = output
        if output.requires_grad:
            output.register_hook(self._save_grad)

    def _save_grad(self, grad):
        self.gradients = grad

    def generate(self, input_tensor, class_index):
        """input_tensor: (1, 1, H, W). Returns (cam in [0,1] of shape (h, w), logits)."""
        self.model.eval()
        self.model.zero_grad(set_to_none=True)
        with torch.enable_grad():
            logits = self.model(input_tensor)
            logits[0, class_index].backward()
        acts, grads = self.activations[0].detach(), self.gradients[0].detach()
        weights = grads.mean(dim=(1, 2))
        cam = F.relu((weights[:, None, None] * acts).sum(0)).cpu().numpy()
        self.activations = self.gradients = None
        self.model.zero_grad(set_to_none=True)
        cam = (cam - cam.min()) / (cam.max() - cam.min()) if cam.max() > cam.min() else np.zeros_like(cam)
        return cam, logits.detach()[0].cpu().numpy()


def _colorize(cam):
    if _CMAP is not None:
        return (_CMAP(cam)[..., :3] * 255).astype(np.uint8)
    return np.stack([cam * 255, np.zeros_like(cam), (1 - cam) * 255], -1).astype(np.uint8)


def overlay_png_b64(gray: np.ndarray, cam: np.ndarray, alpha=0.45, size=448) -> str:
    """Blend the heatmap over the grayscale X-ray; return a PNG data URL."""
    base = Image.fromarray(gray).convert("RGB").resize((size, size), Image.Resampling.BILINEAR)
    cam_big = np.asarray(Image.fromarray((cam * 255).astype(np.uint8)).resize((size, size), Image.Resampling.BICUBIC)) / 255.0
    heat = _colorize(cam_big).astype(np.float32)
    # Fade the overlay where the map is weak so the anatomy stays visible.
    a = (alpha * np.clip(cam_big, 0.15, 1.0))[..., None]
    blended = (np.asarray(base, dtype=np.float32) * (1 - a) + heat * a).astype(np.uint8)
    buf = BytesIO()
    Image.fromarray(blended).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def gray_png_b64(gray: np.ndarray, size=448) -> str:
    buf = BytesIO()
    Image.fromarray(gray).resize((size, size), Image.Resampling.BILINEAR).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
