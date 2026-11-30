import {expect,type Page} from "@playwright/test";

function syntheticBuyerPdf() {
  const content="BT /F1 12 Tf 40 760 Td (Synthetic buyer authorization) Tj ET";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length "+Buffer.byteLength(content)+" >>\nstream\n"+content+"\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];
  let output="%PDF-1.4\n";
  const offsets=[0];
  for(const [index,body] of objects.entries()){
    offsets.push(Buffer.byteLength(output));
    output+=(index+1)+" 0 obj\n"+body+"\nendobj\n";
  }
  const xref=Buffer.byteLength(output);
  output+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n";
  for(const offset of offsets.slice(1))output+=String(offset).padStart(10,"0")+" 00000 n \n";
  return Buffer.from(output+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
}

/** Uses the two-buyer mobile contract already opened by the surrounding browser test. */
export async function verifyMobileBuyerEvidence(page:Page) {
  const material=page.locator(".evidence").filter({has:page.getByText("上传材料",{exact:true})});
  await expect(material).toHaveCount(1);
  await material.locator(".buyer-missing-field input").fill("测试缺项：补交收入证明");
  const review=page.waitForResponse(r=>r.request().method()==="PUT" && r.url().endsWith("/buyer-documents/review"));
  const refreshed=page.waitForResponse(r=>r.request().method()==="GET" && r.url().endsWith("/buyer-documents"));
  await material.getByText("保存核验",{exact:true}).click();
  expect((await review).ok()).toBe(true);
  expect((await refreshed).ok()).toBe(true);
  await expect(material.locator(".buyer-missing-field input")).toHaveValue("测试缺项：补交收入证明");
  await material.locator(".buyer-consent-field input").fill("TEST-BUYER-AUTH-01");
  const fixture=syntheticBuyerPdf();
  const picking=page.waitForEvent("filechooser");
  await material.getByText("选择文件",{exact:true}).click();
  await (await picking).setFiles({
    name:"buyer-fixture.pdf",
    mimeType:"application/pdf",
    buffer:fixture
  });
  await expect(material.getByText("重新选择材料",{exact:true})).toBeVisible();
  const archive=material.locator("uni-button:not([disabled]):not([aria-disabled=true])").filter({hasText:"归档到当前买受人"});
  await expect(archive).toBeVisible();
  const upload=page.waitForResponse(r=>r.request().method()==="POST" && /\/buyer-documents$/.test(r.url()));
  await archive.click();
  expect((await upload).ok()).toBe(true);
  await expect(material.getByText("合同核验查看",{exact:true})).toBeVisible();
  const content=page.waitForResponse(r=>r.request().method()==="GET" && /\/buyer-documents\/\d+\/content(?:\?|$)/.test(r.url()));
  await material.getByText("合同核验查看",{exact:true}).click();
  const response=await content;
  expect(response.request().headers()["x-transport-encrypted"]).toBe("1");
  expect(new URL(response.url()).searchParams.has("purpose")).toBe(false);
  const contentPath=new URL(response.url()).pathname;
  const materialBase=contentPath.slice(0,-"/content".length);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.body()).toEqual(fixture);
  await material.getByText("结束调阅",{exact:true}).click();
  await material.getByText("撤回材料",{exact:true}).click();
  const withdrawn=page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname===materialBase+"/revoke");
  await page.locator(".uni-modal__btn_primary").filter({hasText:"撤回"}).click();
  expect((await withdrawn).ok()).toBe(true);
  await expect(material.getByText("身份证明 · 已撤回",{exact:true})).toBeVisible();
  await expect(material.getByText("合同核验查看",{exact:true})).toHaveCount(0);
}
