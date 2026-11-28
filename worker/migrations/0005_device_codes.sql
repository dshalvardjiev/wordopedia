-- Device codes (docs/tracking.md): a device is identified by the first 8 characters of its random id. The app shows
-- them in its menu, a parent can enter them on another installation, and the Worker stores only them. Rows stored
-- before carry the full id: shortened the same way, so every device keeps its history.
UPDATE events SET dev = lower(substr(dev, 1, 8)) WHERE length(dev) > 8;
INSERT OR IGNORE INTO blocked_devices (dev, note) SELECT lower(substr(dev, 1, 8)), note FROM blocked_devices WHERE length(dev) > 8;
DELETE FROM blocked_devices WHERE length(dev) > 8;
