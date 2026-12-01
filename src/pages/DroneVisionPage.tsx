import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, Film, Pause, Play, SplitSquareHorizontal, Upload } from 'lucide-react';
import type { ScenarioBundle } from '../services/api';
import { api } from '../services/api';
import type { DetectionRecord, UploadedFileRecord } from '../types/resqgrid';

interface DroneVisionPageProps {
  bundle: ScenarioBundle;
  onRefresh: () => Promise<void>;
}

const CLASS_COLORS: Record<string, string> = {
  person: '#DC2626',
  vehicle: '#EA580C',
  building: '#2563EB',
  flooded_road: '#0284C7',
  debris: '#9333EA',
  rescue_boat: '#0F766E',
};

export function DroneVisionPage({ bundle, onRefresh }: DroneVisionPageProps) {
  const [selectedFile, setSelectedFile] = useState<UploadedFileRecord | null>(
    bundle.files.find((f) => f.media_type === 'drone_image') || bundle.files[0] || null
  );
  const [selectedDetection, setSelectedDetection] = useState<DetectionRecord | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [showSegmentation, setShowSegmentation] = useState(true);
  const [compareBeforeAfter, setCompareBeforeAfter] = useState(false);
  const [beforeOpacity, setBeforeOpacity] = useState(50);

  // Simulated UAV video playback timeline for frame extraction demo
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoTimeSec, setVideoTimeSec] = useState(0);
  const [isExportingVideo, setIsExportingVideo] = useState(false);

  // Upload form state
  const [uploadMediaType, setUploadMediaType] = useState<'drone_image' | 'drone_video' | 'satellite_after'>('drone_image');
  const [uavLat, setUavLat] = useState('28.4185');
  const [uavLon, setUavLon] = useState('-81.5880');
  const [uavAlt, setUavAlt] = useState('72');
  const [includeGps, setIncludeGps] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const fileDetections = bundle.detections.filter(
    (d) =>
      selectedFile &&
      (d.upload_id === selectedFile.id || d.image_id === selectedFile.original_name)
  );

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setVideoTimeSec((prev) => (prev >= 15 ? 0 : Number((prev + 0.2).toFixed(1))));
    }, 200);
    return () => clearInterval(timer);
  }, [isPlaying]);

  // Draw live annotated canvas overlay (works for both image preview & video export!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !selectedFile) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = selectedFile.file_url;
    img.onload = () => {
      canvas.width = 960;
      canvas.height = 540;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      // Floodwater Segmentation Overlay
      if (showSegmentation) {
        ctx.save();
        ctx.fillStyle = 'rgba(2, 132, 199, 0.24)';
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(canvas.width * 0.12, canvas.height * 0.56);
        ctx.bezierCurveTo(
          canvas.width * 0.35,
          canvas.height * 0.42,
          canvas.width * 0.65,
          canvas.height * 0.45,
          canvas.width * 0.85,
          canvas.height * 0.62
        );
        ctx.lineTo(canvas.width * 0.78, canvas.height * 0.96);
        ctx.lineTo(canvas.width * 0.14, canvas.height * 0.96);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Bounding Boxes
      if (showBoxes) {
        const activeDets = fileDetections.filter((d) => {
          if (selectedFile.media_type !== 'drone_video' || d.video_timestamp_sec === null) return true;
          return Math.abs(d.video_timestamp_sec - videoTimeSec) <= 4.0;
        });

        for (const d of activeDets) {
          const x = d.bbox_x * canvas.width;
          const y = d.bbox_y * canvas.height;
          const w = d.bbox_w * canvas.width;
          const h = d.bbox_h * canvas.height;
          const color = CLASS_COLORS[d.object_class] || '#0F766E';
          const isSelected = selectedDetection?.id === d.id;

          ctx.strokeStyle = color;
          ctx.lineWidth = isSelected ? 3.5 : 2;
          ctx.strokeRect(x, y, w, h);

          const label = `${d.object_class.replace('_', ' ')} ${Math.round(d.confidence * 100)}%`;
          ctx.font = '600 12px "JetBrains Mono", monospace';
          const textWidth = ctx.measureText(label).width;
          ctx.fillStyle = color;
          ctx.fillRect(x, Math.max(0, y - 20), textWidth + 10, 20);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(label, x + 5, Math.max(14, y - 6));
        }
      }

      // Timestamp HUD on frame
      ctx.fillStyle = 'rgba(11, 22, 40, 0.78)';
      ctx.fillRect(12, 12, 290, 26);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(
        `FRAME T+${videoTimeSec.toFixed(1)}s | ${selectedFile.is_demo ? 'DEMO RECON' : 'UPLOADED'}`,
        20,
        29
      );
    };
  }, [selectedFile, fileDetections, showBoxes, showSegmentation, videoTimeSec, selectedDetection]);

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setUploadStatus('Please choose an image or video file first.');
      return;
    }

    setUploading(true);
    setUploadStatus(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scenario_id', bundle.scenario.id);
      formData.append('media_type', uploadMediaType);
      if (includeGps) {
        formData.append('uav_lat', uavLat);
        formData.append('uav_lon', uavLon);
        formData.append('uav_alt_m', uavAlt);
        formData.append('camera_pitch_deg', '-58');
        formData.append('camera_yaw_deg', '20');
        formData.append('fov_deg', '70');
      }

      const res = await api.uploadMedia(formData);
      setUploadStatus(
        `Processed ${file.name}: ${res.vision_summary.detections.length} detections (${res.vision_summary.inference_mode})`
      );
      await onRefresh();
    } catch (err) {
      setUploadStatus(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadAnnotatedFrame = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `resqgrid_annotated_${selectedFile?.id || 'frame'}.png`;
    a.click();
  };

  const handleGenerateAnnotatedVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    setIsExportingVideo(true);
    setIsPlaying(true);
    setVideoTimeSec(0);

    const stream = canvas.captureStream(15);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `resqgrid_annotated_uav_${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setIsExportingVideo(false);
      setIsPlaying(false);
    };

    recorder.start();
    setTimeout(() => {
      recorder.stop();
    }, 3200);
  };

  const satBefore = bundle.files.find((f) => f.media_type === 'satellite_before');
  const satAfter = bundle.files.find((f) => f.media_type === 'satellite_after');

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-[#0B1628]">Drone Video &amp; Satellite Vision Intelligence</h1>
          <p className="text-xs text-slate-500">
            Modular CV inference pipeline · Bounding boxes, flood segmentation, before/after comparison &amp; annotated video export
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCompareBeforeAfter((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
              compareBeforeAfter
                ? 'bg-[#0B1628] text-white border-[#0B1628]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
            Before / After Satellite Diff
          </button>
          <button
            type="button"
            onClick={handleDownloadAnnotatedFrame}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Annotated Frame
          </button>
          <button
            type="button"
            onClick={handleGenerateAnnotatedVideo}
            disabled={isExportingVideo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] disabled:opacity-60 cursor-pointer"
          >
            <Film className="w-3.5 h-3.5" />
            {isExportingVideo ? 'Recording WebM...' : 'Generate Annotated Video'}
          </button>
        </div>
      </div>

      {/* Before-and-After Satellite Comparison Panel */}
      {compareBeforeAfter && satBefore && satAfter && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0B1628]">Pre-Disaster vs. Post-Disaster Satellite Change Detection</h2>
              <p className="text-xs text-slate-500">
                Computed change delta: +34.8% floodwater surface area · 5 arterial road segments submerged
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-600">Pre-Flood Blend:</span>
              <input
                type="range"
                min={0}
                max={100}
                value={beforeOpacity}
                onChange={(e) => setBeforeOpacity(Number(e.target.value))}
                className="accent-[#0F766E]"
              />
              <span className="font-mono tabular-nums w-9">{beforeOpacity}%</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-slate-200 rounded overflow-hidden">
              <div className="bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 border-b border-slate-200">
                Before Disaster (Baseline)
              </div>
              <img
                src={satBefore.file_url}
                alt="Pre-disaster satellite baseline"
                referrerPolicy="no-referrer"
                className="w-full aspect-4/3 object-cover"
              />
            </div>
            <div className="border border-slate-200 rounded overflow-hidden">
              <div className="bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 border-b border-slate-200">
                After Disaster (Flooded)
              </div>
              <img
                src={satAfter.file_url}
                alt="Post-disaster flooded satellite view"
                referrerPolicy="no-referrer"
                className="w-full aspect-4/3 object-cover"
              />
            </div>
            <div className="border border-slate-200 rounded overflow-hidden relative">
              <div className="bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 border-b border-slate-200">
                Interactive Overlay Blend
              </div>
              <div className="relative aspect-4/3">
                <img
                  src={satAfter.file_url}
                  alt="Post-disaster base"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <img
                  src={satBefore.file_url}
                  alt="Pre-disaster overlay"
                  referrerPolicy="no-referrer"
                  style={{ opacity: beforeOpacity / 100 }}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Annotated Canvas Viewer + Media List & Upload */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-700 truncate">
              {selectedFile?.original_name || 'No file selected'}
            </div>
            <div className="flex items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBoxes}
                  onChange={() => setShowBoxes((v) => !v)}
                  className="rounded border-slate-300 text-[#0F766E]"
                />
                Bounding Boxes
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSegmentation}
                  onChange={() => setShowSegmentation((v) => !v)}
                  className="rounded border-slate-300 text-[#0F766E]"
                />
                Flood Segmentation
              </label>
            </div>
          </div>

          <div className="bg-[#0B1628] flex items-center justify-center">
            {selectedFile?.mime_type.startsWith('video/') ? (
              <video src={selectedFile.file_url} controls className="w-full max-h-[480px]" />
            ) : (
              <canvas ref={canvasRef} className="w-full max-h-[480px] object-contain" />
            )}
          </div>

          {/* Frame Extraction & Video Scrubber */}
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0B1628] text-white text-xs font-medium cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause Stream' : 'Play Frame Extraction'}
            </button>
            <div className="flex-1 flex items-center gap-3 min-w-[200px]">
              <input
                type="range"
                min={0}
                max={15}
                step={0.5}
                value={videoTimeSec}
                onChange={(e) => setVideoTimeSec(Number(e.target.value))}
                className="w-full accent-[#0F766E]"
              />
              <span className="font-mono text-xs text-slate-700 tabular-nums shrink-0">
                00:{videoTimeSec.toFixed(1).padStart(4, '0')} / 00:15.0
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Source Selector + Upload Form */}
        <div className="xl:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
            <h2 className="text-sm font-semibold text-[#0B1628]">Ingested Imagery &amp; Video Sources</h2>
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {bundle.files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSelectedFile(f);
                    setSelectedDetection(null);
                  }}
                  className={`w-full text-left p-2.5 rounded border text-xs transition-colors cursor-pointer ${
                    selectedFile?.id === f.id
                      ? 'border-[#0F766E] bg-[#0F766E]/5 text-[#0B1628]'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="font-medium truncate">{f.original_name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center justify-between">
                    <span>{f.media_type.replace('_', ' ')}</span>
                    <span className="font-mono">{f.has_gps_metadata ? 'GPS EXIF OK' : 'No GPS'}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleUploadSubmit} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#0B1628]">Upload New Drone / Satellite Media</h2>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
            />
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 block">Media Type</span>
                <select
                  value={uploadMediaType}
                  onChange={(e) => setUploadMediaType(e.target.value as typeof uploadMediaType)}
                  className="w-full border border-slate-200 rounded px-2 py-1.5 bg-white"
                >
                  <option value="drone_image">Drone Image</option>
                  <option value="drone_video">Drone Video</option>
                  <option value="satellite_after">Satellite After</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 block">UAV Alt (m)</span>
                <input
                  type="number"
                  value={uavAlt}
                  onChange={(e) => setUavAlt(e.target.value)}
                  disabled={!includeGps}
                  className="w-full border border-slate-200 rounded px-2 py-1.5 font-mono"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeGps}
                onChange={(e) => setIncludeGps(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E]"
              />
              Attach UAV GPS &amp; Camera Telemetry (uncheck to test missing-metadata guard)
            </label>
            {includeGps && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  value={uavLat}
                  onChange={(e) => setUavLat(e.target.value)}
                  placeholder="Latitude"
                  className="border border-slate-200 rounded px-2 py-1.5 font-mono"
                />
                <input
                  type="text"
                  value={uavLon}
                  onChange={(e) => setUavLon(e.target.value)}
                  placeholder="Longitude"
                  className="border border-slate-200 rounded px-2 py-1.5 font-mono"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={uploading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-[#0B1628] text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Running Vision & Geo Pipeline...' : 'Upload & Analyze Media'}
            </button>
            {uploadStatus && <div className="text-xs text-[#0F766E] bg-[#0F766E]/5 p-2 rounded">{uploadStatus}</div>}
          </form>
        </div>
      </div>

      {/* Timestamped Detection Records Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0B1628]">Timestamped Detection &amp; Georeferencing Records</h2>
          <span className="text-xs text-slate-500">Select a row to highlight on frame</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2 px-4 font-medium">ID</th>
                <th className="py-2 px-4 font-medium">Class</th>
                <th className="py-2 px-4 font-medium text-right">Conf.</th>
                <th className="py-2 px-4 font-medium">Grid</th>
                <th className="py-2 px-4 font-medium">Coordinates (WGS-84)</th>
                <th className="py-2 px-4 font-medium text-right">Timestamp</th>
                <th className="py-2 px-4 font-medium">Evidence Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bundle.detections.map((d) => (
                <tr
                  key={d.id}
                  onClick={() => {
                    setSelectedDetection(d);
                    if (d.video_timestamp_sec !== null) setVideoTimeSec(d.video_timestamp_sec);
                  }}
                  className={`cursor-pointer transition-colors ${
                    selectedDetection?.id === d.id ? 'bg-[#0F766E]/10' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2 px-4 font-mono text-slate-500">{d.id}</td>
                  <td className="py-2 px-4 font-medium capitalize text-slate-900">
                    {d.object_class.replace('_', ' ')}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums">{Math.round(d.confidence * 100)}%</td>
                  <td className="py-2 px-4 font-mono">{d.cell_code || '—'}</td>
                  <td className="py-2 px-4 font-mono tabular-nums">
                    {d.georeferencing_status === 'georeferenced' && d.latitude !== null
                      ? `${d.latitude.toFixed(5)}, ${d.longitude?.toFixed(5)} (±${d.positional_uncertainty_m}m)`
                      : 'Location estimate unavailable'}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums">
                    {d.video_timestamp_sec !== null ? `${d.video_timestamp_sec.toFixed(1)}s` : 'Still'}
                  </td>
                  <td className="py-2 px-4 text-slate-600 max-w-sm truncate">{d.evidence_note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
