package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.ModelNode;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.*;
import java.util.*;
import javax.imageio.*;
import javax.imageio.stream.ImageInputStream;

/** Produces an orientation reference and editable massing candidates in normalized image coordinates. */
final class ProjectPlanImage {
    record Result(byte[] jpeg, int width, int height, List<ModelNode> nodes) {}
    private record Box(int x, int y, int width, int height) {}

    static Result read(InputStream input) throws IOException {
        try (ImageInputStream stream = ImageIO.createImageInputStream(input)) {
            if (stream == null) throw invalidImage();
            Iterator<ImageReader> readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw invalidImage();
            ImageReader reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!Set.of("jpeg", "jpg", "png").contains(format)) throw invalidImage();
                reader.setInput(stream, true, true);
                int w = reader.getWidth(0), h = reader.getHeight(0);
                if (w < 32 || h < 32 || (long) w * h > 48_000_000L) throw invalidImage();
                ImageReadParam param = reader.getDefaultReadParam();
                int sample = Math.max(1, (int) Math.ceil(Math.max(w,h) / 1800.0));
                param.setSourceSubsampling(sample, sample, 0, 0);
                BufferedImage image = resize(reader.read(0, param), 1800);
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                ImageIO.write(image, "jpeg", bytes);
                return new Result(bytes.toByteArray(), image.getWidth(), image.getHeight(), candidates(image));
            } finally {
                reader.dispose();
            }
        }
    }

    private static BizException invalidImage() {
        return new BizException("RE_PLAN_IMAGE_INVALID", "请上传清晰的 JPG 或 PNG 图片，短边至少 32 像素，总像素不超过 4800 万");
    }

    private static BufferedImage resize(BufferedImage source, int longest) {
        double ratio = Math.min(1.0, longest / (double) Math.max(source.getWidth(), source.getHeight()));
        BufferedImage image = new BufferedImage(Math.max(1, (int)(source.getWidth() * ratio)),
                Math.max(1, (int)(source.getHeight() * ratio)), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0,0,image.getWidth(),image.getHeight());
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(source,0,0,image.getWidth(),image.getHeight(),null);
        } finally {
            g.dispose();
        }
        return image;
    }

    private static List<ModelNode> candidates(BufferedImage source) {
        BufferedImage scan = resize(source, 640);
        int w = scan.getWidth(), h = scan.getHeight();
        List<Box> boxes = components(scan, true);
        boolean labels = !boxes.isEmpty();
        if (!labels) boxes = components(scan, false);
        List<ModelNode> nodes = new ArrayList<>();
        for (Box box : boxes) {
            double x = (box.x + box.width * 0.5) / w;
            double z = (box.y + box.height * (labels ? 0.95 : 0.5)) / h;
            nodes.add(new ModelNode("node-" + (nodes.size() + 1), null, x, Math.min(0.99, z),
                    Math.min(0.3, box.width / (double)w * (labels ? 1.6 : 1)),
                    Math.min(0.3, box.height / (double)h * (labels ? 0.8 : 1)), 0, null, false));
        }
        return nodes;
    }

    private static List<Box> components(BufferedImage img, boolean labels) {
        int w=img.getWidth(), h=img.getHeight();
        boolean[] mask=new boolean[w*h];
        for (int y=0; y<h; y++) {
            for (int x=0; x<w; x++) {
                int color=img.getRGB(x,y), r=(color>>16)&255, g=(color>>8)&255, b=color&255;
                mask[y*w+x] = labels ? r>128 && r>g*1.7 && r>b*1.5 : Math.max(r,Math.max(g,b))<125;
            }
        }
        int[] queue=new int[w*h];
        ArrayList<Box> boxes=new ArrayList<>();
        for (int i=0; i<mask.length; i++) {
            if (!mask[i]) continue;
            queue[0]=i; mask[i]=false;
            int head=0, count=1, minX=w, maxX=0, minY=h, maxY=0;
            while (head<count) {
                int n=queue[head++], x=n%w, y=n/w;
                minX=Math.min(minX,x); maxX=Math.max(maxX,x); minY=Math.min(minY,y); maxY=Math.max(maxY,y);
                if (x>0 && mask[n-1]) { mask[n-1]=false; queue[count++]=n-1; }
                if (x+1<w && mask[n+1]) { mask[n+1]=false; queue[count++]=n+1; }
                if (y>0 && mask[n-w]) { mask[n-w]=false; queue[count++]=n-w; }
                if (y+1<h && mask[n+w]) { mask[n+w]=false; queue[count++]=n+w; }
            }
            int bw=maxX-minX+1, bh=maxY-minY+1;
            double fill=count/(double)(bw*bh), aspect=bw/(double)bh;
            int minDim=Math.max(4,Math.min(w,h)/85);
            if (bw<minDim || bh<minDim || bw>w*(labels?0.10:0.26) || bh>h*(labels?0.14:0.26)) continue;
            if (aspect < (labels?0.63:0.28) || aspect > (labels?1.75:4.0) || fill < (labels?0.37:0.14)) continue;
            boxes.add(new Box(minX,minY,bw,bh));
        }
        boxes.sort(Comparator.comparingInt(Box::y).thenComparingInt(Box::x));
        return boxes.stream().limit(300).toList();
    }
}
