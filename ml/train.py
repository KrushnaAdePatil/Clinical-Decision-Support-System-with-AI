"""
Model Training Script for PulmoSight CDSS
Trains ResNet-18 on the dataset at Dataset/XRays and evaluates test performance.
Saves model weights, class indices, and full evaluation metrics.
"""

import os
import json
import random
import time
from pathlib import Path
from PIL import Image

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader
from torchvision import transforms
from sklearn.metrics import classification_report, confusion_matrix, accuracy_score

from model import ChestResNet, THORACIC_CLASSES

# Set random seed for reproducibility
SEED = 42
random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

class ChestXRayDataset(Dataset):
    def __init__(self, image_paths, labels, transform=None):
        self.image_paths = image_paths
        self.labels = labels
        self.transform = transform

    def __len__(self):
        return len(self.image_paths)

    def __getitem__(self, idx):
        path = self.image_paths[idx]
        image = Image.open(path).convert("RGB")
        label = self.labels[idx]

        if self.transform:
            image = self.transform(image)

        return image, label

def load_data(data_dir, max_per_class=100):
    image_paths = []
    labels = []
    
    classes = [c for c in sorted(os.listdir(data_dir)) if os.path.isdir(os.path.join(data_dir, c))]
    class_to_idx = {cls_name: idx for idx, cls_name in enumerate(classes)}

    print(f"Loading data from {data_dir} (up to {max_per_class} per class)...")
    for cls_name in classes:
        cls_dir = os.path.join(data_dir, cls_name)
        files = [os.path.join(cls_dir, f) for f in os.listdir(cls_dir) if f.lower().endswith(('.png', '.jpg', '.jpeg'))]
        random.shuffle(files)
        selected = files[:max_per_class]
        
        for f in selected:
            image_paths.append(f)
            labels.append(class_to_idx[cls_name])
            
        print(f"  [{cls_name}]: {len(selected)} images selected")

    return image_paths, labels, classes, class_to_idx

def main():
    root_dir = Path(__file__).resolve().parent.parent
    dataset_dir = root_dir / "Dataset" / "XRays"
    train_dir = dataset_dir / "train"
    test_dir = dataset_dir / "test"
    output_dir = root_dir / "models"
    output_dir.mkdir(parents=True, exist_ok=True)

    print("=" * 60)
    print("PulmoSight CDSS - Training ResNet-18 on Chest X-Ray Dataset")
    print("=" * 60)

    # 1. Load balanced datasets
    train_paths, train_labels, classes, class_to_idx = load_data(str(train_dir), max_per_class=100)
    test_paths, test_labels, _, _ = load_data(str(test_dir), max_per_class=25)

    print(f"\nTotal training samples: {len(train_paths)}")
    print(f"Total testing samples: {len(test_paths)}")
    print(f"Classes ({len(classes)}): {classes}")

    # 2. Data transforms
    train_transforms = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomRotation(degrees=10),
        transforms.ColorJitter(brightness=0.1, contrast=0.1),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
    ])

    test_transforms = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
    ])

    train_dataset = ChestXRayDataset(train_paths, train_labels, transform=train_transforms)
    test_dataset = ChestXRayDataset(test_paths, test_labels, transform=test_transforms)

    train_loader = DataLoader(train_dataset, batch_size=32, shuffle=True, num_workers=0)
    test_loader = DataLoader(test_dataset, batch_size=32, shuffle=False, num_workers=0)

    # 3. Model setup
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"\nUsing compute device: {device}")

    model = ChestResNet(num_classes=len(classes), pretrained=True)
    model = model.to(device)

    # Freeze earlier layers for fast, stable transfer learning
    for name, param in model.backbone.named_parameters():
        if "layer4" not in name and "fc" not in name:
            param.requires_grad = False

    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.AdamW(filter(lambda p: p.requires_grad, model.parameters()), lr=3e-4, weight_decay=1e-4)

    # 4. Training loop
    epochs = 4
    history = {"train_loss": [], "test_loss": [], "test_accuracy": []}

    for epoch in range(1, epochs + 1):
        start_time = time.time()
        model.train()
        running_loss = 0.0

        for batch_idx, (images, targets) in enumerate(train_loader):
            images, targets = images.to(device), targets.to(device)
            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, targets)
            loss.backward()
            optimizer.step()
            running_loss += loss.item() * images.size(0)

        epoch_loss = running_loss / len(train_dataset)

        # Validation on test set
        model.eval()
        val_loss = 0.0
        correct = 0
        all_preds = []
        all_targets = []

        with torch.no_grad():
            for images, targets in test_loader:
                images, targets = images.to(device), targets.to(device)
                outputs = model(images)
                loss = criterion(outputs, targets)
                val_loss += loss.item() * images.size(0)
                _, preds = torch.max(outputs, 1)
                correct += (preds == targets).sum().item()
                all_preds.extend(preds.cpu().numpy())
                all_targets.extend(targets.cpu().numpy())

        val_epoch_loss = val_loss / len(test_dataset)
        val_acc = correct / len(test_dataset)
        elapsed = time.time() - start_time

        history["train_loss"].append(round(epoch_loss, 4))
        history["test_loss"].append(round(val_epoch_loss, 4))
        history["test_accuracy"].append(round(val_acc * 100, 2))

        print(f"Epoch [{epoch}/{epochs}] ({elapsed:.1f}s) - Train Loss: {epoch_loss:.4f} | Test Loss: {val_epoch_loss:.4f} | Test Acc: {val_acc * 100:.2f}%")

    # 5. Final Evaluation & Metrics Generation
    print("\nComputing comprehensive test evaluation metrics...")
    report_dict = classification_report(all_targets, all_preds, target_names=classes, output_dict=True, zero_division=0)
    conf_matrix = confusion_matrix(all_targets, all_preds).tolist()
    final_acc = accuracy_score(all_targets, all_preds)

    metrics_payload = {
        "overall_accuracy": round(final_acc * 100, 2),
        "total_train_samples": len(train_paths),
        "total_test_samples": len(test_paths),
        "classes": classes,
        "epochs": epochs,
        "history": history,
        "classification_report": report_dict,
        "confusion_matrix": conf_matrix,
        "trained_date": time.strftime("%Y-%m-%d %H:%M:%S")
    }

    # 6. Save Artifacts
    model_path = output_dir / "chest_xray_model.pth"
    torch.save(model.state_dict(), str(model_path))
    print(f"✓ Model weights saved to: {model_path}")

    classes_path = output_dir / "classes.json"
    with open(classes_path, "w") as f:
        json.dump(classes, f, indent=2)
    print(f"✓ Class labels saved to: {classes_path}")

    metrics_path = output_dir / "metrics.json"
    with open(metrics_path, "w") as f:
        json.dump(metrics_payload, f, indent=2)
    print(f"✓ Metrics saved to: {metrics_path}")

    print("\n" + "=" * 60)
    print(f"Training Complete! Final Test Accuracy: {final_acc * 100:.2f}%")
    print("=" * 60)

if __name__ == "__main__":
    main()
