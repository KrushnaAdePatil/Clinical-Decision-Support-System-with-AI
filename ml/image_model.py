"""Shared definitions for the chest X-ray image model.

Named image_model (not model) because torchxrayvision imports its own "model" package.
Training (ml/train_image.py), feature extraction and the web app all import
from here, so image preprocessing is identical everywhere.

Every model takes the same input: (N, 1, S, S) grayscale floats in [0, 1], S = 224 or 320
(stored in the checkpoint as image_size).
Each model converts that to the format its pretrained weights expect.

Architectures:
  resnet18, densenet121      torchvision, ImageNet-pretrained (photos)
  xrv-chex, xrv-mimic_ch     TorchXRayVision DenseNet-121 pretrained on chest
                             X-rays: CheXpert (Stanford) or MIMIC-CXR (Boston).
                             Neither dataset contains NIH images, so these
                             weights have never seen our test images.
                             (The xrv "nih", "all" and "rsna" weights are NOT
                             used: they include NIH images.)
"""

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image
from torchvision.models import DenseNet121_Weights, ResNet18_Weights, densenet121, resnet18

CLASSES = [
    "Atelectasis", "Cardiomegaly", "Consolidation", "Edema", "Effusion",
    "Emphysema", "Fibrosis", "Infiltration", "Mass", "Nodule",
    "Pleural_Thickening", "Pneumonia", "Pneumothorax",
]

IMAGE_SIZE = 224
IMAGENET_MEAN = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
IMAGENET_STD = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)

XRV_WEIGHTS = {"xrv-chex": "densenet121-res224-chex", "xrv-mimic_ch": "densenet121-res224-mimic_ch"}
# Our class -> pretrained xrv output used to initialise its classifier row.
XRV_HEAD_INIT = {
    "Atelectasis": "Atelectasis", "Cardiomegaly": "Cardiomegaly", "Consolidation": "Consolidation",
    "Edema": "Edema", "Effusion": "Effusion", "Pneumonia": "Pneumonia", "Pneumothorax": "Pneumothorax",
    "Mass": "Lung Lesion", "Nodule": "Lung Lesion", "Infiltration": "Lung Opacity",
}


def _head(in_features: int, dropout: float) -> nn.Module:
    linear = nn.Linear(in_features, len(CLASSES))
    return nn.Sequential(nn.Dropout(dropout), linear) if dropout > 0 else linear


def _last_linear(head: nn.Module) -> nn.Linear:
    return head[-1] if isinstance(head, nn.Sequential) else head


class ImageModel(nn.Module):
    """Wraps a CNN so that every architecture takes (N, 1, H, W) floats in [0, 1]."""

    def __init__(self, arch: str = "densenet121", pretrained: bool = True, dropout: float = 0.0):
        super().__init__()
        self.arch = arch
        if arch == "resnet18":
            self.net = resnet18(weights=ResNet18_Weights.DEFAULT if pretrained else None)
            self.net.fc = _head(self.net.fc.in_features, dropout)
        elif arch == "densenet121":
            self.net = densenet121(weights=DenseNet121_Weights.DEFAULT if pretrained else None)
            self.net.classifier = _head(self.net.classifier.in_features, dropout)
        elif arch in XRV_WEIGHTS:
            import torchxrayvision as xrv
            source = xrv.models.DenseNet(weights=XRV_WEIGHTS[arch]) if pretrained else xrv.models.DenseNet(num_classes=18)
            self.features = source.features
            self.head = _head(1024, dropout)
            if pretrained:  # warm-start matching diseases from the pretrained classifier
                with torch.no_grad():
                    linear = _last_linear(self.head)
                    for i, c in enumerate(CLASSES):
                        src = XRV_HEAD_INIT.get(c)
                        if src in source.pathologies:
                            j = source.pathologies.index(src)
                            linear.weight[i] = source.classifier.weight[j]
                            linear.bias[i] = source.classifier.bias[j]
        else:
            raise ValueError(f"Unknown architecture: {arch}")

    def cam_layer(self) -> nn.Module:
        """Last convolutional block (looked up, not stored, so weights aren't registered twice)."""
        if self.arch == "resnet18":
            return self.net.layer4[-1]
        if self.arch == "densenet121":
            return self.net.features.denseblock4
        return self.features.denseblock4

    def forward_with_features(self, x01: torch.Tensor):
        """(logits, pooled features): the same logits as forward(), plus the 1024/512-d image
        features the classifier sees. Used by the normal-vs-abnormal layer (ml/train_normal.py)."""
        if self.arch in XRV_WEIGHTS:
            x = x01 * 2048.0 - 1024.0
            pooled = torch.flatten(F.adaptive_avg_pool2d(F.relu(self.features(x)), 1), 1)
            return self.head(pooled), pooled
        x = x01.expand(-1, 3, -1, -1)
        x = (x - IMAGENET_MEAN.to(x.device)) / IMAGENET_STD.to(x.device)
        if self.arch == "densenet121":
            pooled = torch.flatten(F.adaptive_avg_pool2d(F.relu(self.net.features(x)), 1), 1)
            return self.net.classifier(pooled), pooled
        n = self.net  # resnet18
        x = n.maxpool(n.relu(n.bn1(n.conv1(x))))
        pooled = torch.flatten(n.avgpool(n.layer4(n.layer3(n.layer2(n.layer1(x))))), 1)
        return n.fc(pooled), pooled

    def forward(self, x01: torch.Tensor) -> torch.Tensor:
        if self.arch in XRV_WEIGHTS:
            x = x01 * 2048.0 - 1024.0  # TorchXRayVision scale: [-1024, 1024], 1 channel
            feats = F.relu(self.features(x))
            return self.head(torch.flatten(F.adaptive_avg_pool2d(feats, 1), 1))
        x = x01.expand(-1, 3, -1, -1)
        x = (x - IMAGENET_MEAN.to(x.device)) / IMAGENET_STD.to(x.device)
        return self.net(x)


def build_image_model(arch: str = "densenet121", pretrained: bool = True, dropout: float = 0.0) -> ImageModel:
    return ImageModel(arch, pretrained, dropout)


def gradcam_layer(model: ImageModel) -> nn.Module:
    """Last convolutional block, used for Grad-CAM heatmaps."""
    return model.cam_layer()


def load_image_model(path, device="cpu") -> ImageModel:
    """Rebuild a trained model from a checkpoint saved by ml/train_image.py."""
    ckpt = torch.load(path, map_location=device, weights_only=False)
    model = build_image_model(ckpt.get("arch", "resnet18"), pretrained=False, dropout=ckpt.get("dropout", 0.0))
    state = ckpt["state_dict"]
    if ckpt.get("format") != "wrapped":  # early checkpoints saved the bare torchvision model
        state = {f"net.{k}": v for k, v in state.items()}
    model.load_state_dict(state)
    model.image_size = int(ckpt.get("image_size", IMAGE_SIZE))
    return model.to(device).eval()


# Ensemble: the 13 disease scores are the average of the main model (image_model.pth, 224 px) and these
# extra checkpoints. Each model gets the X-ray resized to its own training size. Grad-CAM, LIME and the
# normal check use the main model only. Chosen on image_val: 0.745 (main alone) -> 0.758 (with the 320 px model).
ENSEMBLE_EXTRAS = ["image_model_320.pth"]


def load_extra_models(models_dir, device="cpu") -> list:
    """The ensemble's extra models that exist on disk (none -> the main model is used alone)."""
    return [load_image_model(models_dir / name, device) for name in ENSEMBLE_EXTRAS if (models_dir / name).exists()]


def to_model_input(gray_uint8: torch.Tensor) -> torch.Tensor:
    """(N, H, W) or (N, 1, H, W) uint8 grayscale -> (N, 1, H, W) float in [0, 1]."""
    x = gray_uint8.float() / 255.0
    return x.unsqueeze(1) if x.dim() == 3 else x


def pil_to_gray(image: Image.Image, size: int = IMAGE_SIZE) -> np.ndarray:
    """Same resize the training cache used (scripts/preprocess_cache.py)."""
    gray = image.convert("L").resize((size, size), Image.Resampling.BILINEAR)
    return np.array(gray, dtype=np.uint8)  # writable copy for torch.from_numpy


def preprocess_pil(image: Image.Image, size: int = IMAGE_SIZE) -> torch.Tensor:
    """PIL image -> (1, 1, size, size) model input."""
    return to_model_input(torch.from_numpy(pil_to_gray(image, size)).unsqueeze(0))
