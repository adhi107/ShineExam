package com.shineexam.portal;

import android.content.Context;
import android.util.Base64;
import java.io.*;
import java.util.*;

/** Bounded chunk transfers avoid copying entire PDF blobs through the bridge. */
final class NativeDocuments implements AutoCloseable {
    static final long MAX_BYTES = 128L * 1024 * 1024;
    interface Completed { void accept(Transfer file); }
    static final class Transfer {
        String id, name, mime, context;
        boolean preview;
        File file;
        OutputStream stream;
        long length;
    }
    private final File directory;
    private final Map<String, Transfer> active = new HashMap<>();
    private final Completed completed;
    NativeDocuments(Context context, Completed completed) {
        directory = new File(context.getCacheDir(), "portal-documents");
        directory.mkdirs(); this.completed = completed;
        File[] old = directory.listFiles();
        if (old != null) for (File file : old) {
            if (file.getName().matches("[a-f0-9-]+\\.pdfcache") && System.currentTimeMillis() - file.lastModified() > 24L * 60 * 60 * 1000) file.delete();
        }
    }
    synchronized String begin(String name, String mime, boolean preview, String context) throws IOException {
        if (active.size() >= 2) throw new IOException("Another document is opening");
        Transfer item = new Transfer(); item.id = UUID.randomUUID().toString();
        item.name = name == null ? "Document" : name.replaceAll("[\\\\/\\p{Cntrl}]", "_");
        item.mime = mime == null ? "application/octet-stream" : mime;
        item.preview = preview; item.context = context == null || context.length() > 4096 ? "{}" : context;
        item.file = new File(directory, item.id + ".pdfcache");
        item.stream = new FileOutputStream(item.file); active.put(item.id, item); return item.id;
    }
    synchronized void append(String id, byte[] bytes) throws IOException {
        append(id, bytes, bytes.length);
    }
    synchronized void append(String id, byte[] bytes, int count) throws IOException {
        Transfer item = active.get(id);
        if (item == null || count < 0 || count > bytes.length || count > 512 * 1024 || item.length + count > MAX_BYTES) throw new IOException("Document transfer limit exceeded");
        item.stream.write(bytes, 0, count); item.length += count;
    }
    synchronized void appendEncoded(String id, String encoded) throws IOException {
        if (encoded.length() > 700 * 1024) throw new IOException("Invalid document chunk");
        append(id, Base64.decode(encoded, Base64.DEFAULT));
    }
    synchronized void finish(String id) throws IOException {
        Transfer item = active.remove(id);
        if (item == null) throw new IOException("Document transfer expired");
        item.stream.close();
        if (item.preview) {
            try (InputStream input = new FileInputStream(item.file)) {
                byte[] header = new byte[5];
                if (input.read(header) != 5 || !Arrays.equals(header, new byte[]{37, 80, 68, 70, 45})) {
                    item.file.delete(); throw new IOException("The response is not a PDF document");
                }
            }
        }
        completed.accept(item);
    }
    synchronized void cancel(String id) {
        Transfer item = active.remove(id);
        if (item != null) { try { item.stream.close(); } catch (IOException ignored) {} item.file.delete(); }
    }
    @Override public synchronized void close() { for (String id : new ArrayList<>(active.keySet())) cancel(id); }
}
