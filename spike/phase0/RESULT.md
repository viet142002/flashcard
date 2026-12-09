# Kết quả giai đoạn 0

## Từ điển

- Nguồn: skypediacode/english-vietnamese-dictionary. Không dùng kaikki (chủ dự án chốt ngày 09/12/2026).
- Giấy phép: "Creative Commons Attribution-ShareAlike 4.0 International". Phải ghi nguồn, kèm ATTRIBUTION.md.
- Ghi chú nguồn gốc: tác giả dùng OVDP (GPLv2) làm tham chiếu để sửa hơn 15.000 từ đầu mục.
- Ví dụ do tác giả repo tự sinh; một phần phiên âm sinh bằng G2P, không lấy từ từ điển gốc.
- Số mục sau chuyển đổi (từ + từ loại): 117.304.
- Dạng biến thể có mục riêng trỏ về từ gốc (went, banks, children, studied).
- Độ phủ 50 từ mục tiêu (dạng gốc): 50/50 có nghĩa, 46 có từ 2 nghĩa, 50 có phiên âm.
- Độ phủ 413 từ viết thường trong 50 câu, tra nguyên dạng: 352 (85%). Phần thiếu chủ yếu là dạng biến thể (techniques, performed, hosted), nên giai đoạn 1 vẫn phải tự đưa về từ gốc.
- Câu thử: 50 câu lấy từ Wikinews tiếng Anh (CC BY), tên bài ghi ở trường source trong sentences.jsonl.
- Nạp thử D1 (5.000 mục): 10.003 dòng ghi, 1,03 MB. Suy ra toàn bộ 117.304 mục: khoảng 234.600 dòng ghi, tức 3 ngày, khoảng 24 MB.

## Model AI (50 câu, giới hạn 5 giây, đã tắt suy luận)

| Model | Trả hợp lệ | p50 | p95 | Neuron/lượt | Lượt/ngày |
| --- | --- | --- | --- | --- | --- |
| @cf/google/gemma-4-26b-a4b-it | 47/50 (3 quá giờ) | 1,4 s | 5 s (tính cả quá giờ) | 3,42 | khoảng 2.900 |
| @cf/aisingapore/gemma-sea-lion-v4-27b-it | 49/50 (1 JSON sai) | 0,9 s | 1,4 s | 9,71 | khoảng 1.000 |

- qwen3-30b-a3b-fp8 trả http 410, không còn dùng được.
- Gemma 4 bật suy luận: một lượt thử mất 6,2 s và 8,35 neuron; tắt đi còn 1,8 s và 2,43 neuron.
- Neuron lấy từ trường usage của API; lượt quá giờ không có số liệu.
- Độ đúng (Claude chấm sơ, chủ dự án chưa soát): Gemma 4 đúng 41/50, SEA-LION đúng 37/50. Câu lỗi tính là sai.
- Cả hai model gần như luôn chép nguyên một nghĩa từ điển, hiếm khi trả -1 để tự dịch.

## Kết luận

Chọn @cf/google/gemma-4-26b-a4b-it (chủ dự án chốt 09/12/2026). Từ điển: skypediacode. Giai đoạn 0 đạt cổng.
