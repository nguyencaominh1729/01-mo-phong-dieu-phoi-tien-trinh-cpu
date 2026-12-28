# Đề tài 01: Mô phỏng điều phối tiến trình CPU (Thuần C++ & Web Thuyết trình)

> **Trang web thuyết trình trực tuyến (GitHub Pages):** https://nguyencaominh1729.github.io/01-mo-phong-dieu-phoi-tien-trinh-cpu/

Bài tập lớn môn **Cấu trúc Dữ liệu và Giải thuật (CTDL & GT)** — **Đề tài 01: Mô phỏng điều phối tiến trình CPU**.
Toàn bộ chương trình lõi được viết **thuần C++, đơn giản, dễ đọc và comment rõ từng phần** trong **1 tệp nguồn duy nhất `main.cpp`** (`using namespace std;`, chỉ dùng đúng **6 thư viện chuẩn**: `<iostream>`, `<fstream>`, `<iomanip>`, `<string>`, `<vector>`, `<limits>` — không dùng thư viện hệ điều hành hay phụ thuộc ngoài), đi kèm **trang web thuyết trình tương tác (`index.html`)** khớp 100% logic và số liệu với `main.cpp`.

## 1. Tính năng đáp ứng yêu cầu đề bài

- **Đọc & kiểm tra dữ liệu đầu vào**:
  - Đọc định dạng `n q` ở dòng đầu và `n` dòng `PID Arrival Burst` (từ tệp hoặc nhập trực tiếp từ bàn phím).
  - Cho phép thay đổi lượng tử thời gian `q` linh hoạt.
  - Từ chối đầy đủ dữ liệu lỗi: **trùng `PID`**, **thời điểm đến âm (`A < 0`)**, **thời lượng CPU không dương (`B <= 0`)**, **lượng tử không dương (`q <= 0`)**, thiếu/thừa dòng hoặc sai định dạng số (từ chối đúng `01_CPU/invalid.txt`).
- **3 thuật toán điều phối trong `main.cpp`**:
  1. **FCFS (`runFCFS`)**: phục vụ theo thứ tự đến, chạy đến khi hoàn thành.
  2. **Round Robin (`runRoundRobin`)**: dùng hàng đợi liên kết tự cài đặt `ReadyQueue` ($O(1)$ `push`/`pop`/`front`), cấp lần lượt từng lượt `min(q, remaining)`.
  3. **Thuật toán cải tiến — RR-HRRN (`runRRHRRN`)**: giữ cơ chế chia lượt theo lượng tử `q` của Round Robin để tránh *Convoy Effect* của FCFS, đồng thời chọn tiến trình sẵn sàng có **tỷ số đáp ứng động lớn nhất**:
     $$R_i(t) = \frac{W_i(t) + \text{rem}_i}{\text{rem}_i} = 1 + \frac{W_i(t)}{\text{rem}_i}$$
     trong đó $W_i(t) = (t - A_i) - (B_i - \text{rem}_i)$ là thời gian chờ tích lũy tính đến thời điểm $t$, và $\text{rem}_i$ là thời lượng CPU còn lại. Cơ chế *aging* tự nhiên trong $W_i(t)$ giúp chống đói CPU (*starvation*).
- **Hiển thị & xác minh bất biến (`verifySchedule`)**:
  - Vẽ biểu đồ Gantt có mốc bắt đầu, kết thúc, mã tiến trình và khoảng CPU rỗi (`[IDLE]`).
  - Lập bảng kết quả cho từng tiến trình: `Arrival`, `Burst`, `FirstRun` (chạy lần đầu), `Completion` (hoàn thành), `Turnaround`, `Waiting`, `Response`, `GanttSum`.
  - Tự động kiểm tra tổng thời lượng trên Gantt của mỗi tiến trình có đúng bằng `Burst` ban đầu hay không, không chồng lấn CPU, `CT >= A + B`, `TAT == WT + B`, `RT <= WT`.
- **Đánh giá & đối chiếu**:
  - Thử nhiều lượng tử `q` trên cùng bộ dữ liệu (Mục 5 trong Menu hoặc tự động trong `--test`).
  - Phân tích chi tiết từng tiến trình khi chuyển từ `FCFS` sang `Round Robin` (tiến trình nào được phục vụ sớm hơn, tiến trình nào phải chờ lâu hơn).
  - Tự cài đặt **Merge Sort ổn định** ($O(n \log n)$) để sắp xếp theo thời điểm đến và **hàng đợi liên kết `ReadyQueue`** ($O(1)$) cho Round Robin.

## 2. Quy ước xử lý (khớp 100% `01_CPU/expected.csv`)

1. **Cùng thời điểm đến (`Arrival` bằng nhau)**: giữ nguyên thứ tự xuất hiện trong dữ liệu đầu vào (bằng Merge Sort ổn định tự cài đặt).
2. **Tiến trình mới đến đúng lúc kết thúc một lượt Round Robin (`arrival <= t`)**: đưa tiến trình mới vào cuối `ReadyQueue` **trước** khi đưa tiến trình vừa hết lượt quay lại cuối hàng đợi.
3. **CPU rỗi (`IDLE`)**: đồng hồ bắt đầu từ `t = 0`; khi chưa có tiến trình nào sẵn sàng, CPU ghi nhận đoạn `[IDLE]` đến thời điểm đến tiếp theo.
4. **Số lần đổi tiến trình (`Switches`)**: đếm số lần CPU chuyển giữa 2 tiến trình **khác nhau**.

## 3. Cấu trúc thư mục

```text
.
├── index.html                      # Trang web thuyết trình tương tác (chạy offline & GitHub Pages)
├── web/
│   ├── css/                        # Giao diện Sáng/Tối, biểu đồ & phông chữ
│   └── js/                         # Bộ mô phỏng JS khớp 100% main.cpp, 5 biểu đồ SVG, nền PCB 60fps
├── main.cpp
├── 01_CPU/                         
│   ├── sample.txt, single.txt, tie.txt, idle.txt
│   ├── cpu10.txt, cpu100.txt, cpu1000.txt
│   ├── invalid.txt
│   └── expected.csv
├── tests/
│   └── custom_cases/               # Bộ kiểm thử tự xây dựng (thường, biên, lỗi)
│       ├── interleaved.txt         # Tiến trình ngắn - dài xen kẽ
│       ├── starvation_stress.txt   # Kiểm tra chống starvation
│       ├── equal_burst.txt         # Thời lượng bằng nhau (ca cải tiến không vượt FCFS)
│       └── err_*.txt               # 5 ca dữ liệu lỗi đầu vào
└── README.md
```

## 4. Hướng dẫn biên dịch và chạy

### Biên dịch (chỉ 1 lệnh duy nhất)

```powershell
g++ -std=c++17 -O2 -Wall -Wextra main.cpp -o main.exe
```

*(Hoặc mở trực tiếp `main.cpp` trong Dev-C++ / Code::Blocks với chuẩn C++11 trở lên rồi nhấn Compile & Run.)*

### Các cách chạy

```powershell
# 1. Chế độ Menu tương tác (chạy trực tiếp, phù hợp khi bảo vệ)
.\main.exe

# 2. Chạy kiểm thử toàn bộ 01_CPU (đối chiếu expected.csv) + bộ tự tạo + ca lỗi + đa lượng tử
.\main.exe --test

# 3. Phân tích chi tiết 1 tệp dữ liệu cụ thể (Gantt + bảng chỉ số + so sánh 3 thuật toán + FCFS->RR)
.\main.exe --file 01_CPU/sample.txt
.\main.exe --file tests/custom_cases/interleaved.txt
```

## 5. Độ phức tạp thuật toán

Gọi $n$ là số tiến trình và $D = \sum_{i=1}^{n} \lceil B_i / q \rceil$ là tổng số lượt cấp phát CPU:

| Thuật toán | Cấu trúc dữ liệu chính | Độ phức tạp thời gian | Độ phức tạp bộ nhớ |
| :--- | :--- | :--- | :--- |
| **FCFS** | Mảng động sắp xếp ổn định | $O(n \log n)$ | $O(n)$ |
| **Round Robin (RR)** | `ReadyQueue` (danh sách liên kết tự cài đặt) | $O(n \log n + D)$ | $O(n + D)$ |
| **RR-HRRN (Cải tiến)** | Danh sách tiến trình sẵn sàng + tỷ số đáp ứng động | $O(n \log n + D \cdot n)$ | $O(n + D)$ |

## 6. Kết quả kiểm thử & so sánh thực tế

Toàn bộ 7 bộ dữ liệu hợp lệ trong `01_CPU/` khớp chính xác `01_CPU/expected.csv` (sai số `< 1e-9`) và toàn bộ 6 ca lỗi đều bị từ chối rõ ràng.

| Bộ dữ liệu | $n$ | $q$ | FCFS AvgWT | RR AvgWT | **RR-HRRN AvgWT** | FCFS AvgRT | RR AvgRT | **RR-HRRN AvgRT** | MaxWT (F / R / **I**) | Switches (R / **I**) | `expected.csv` |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | :---: | :---: |
| `sample` | 2 | 2 | 2.000 | 1.500 | **1.500** | 2.000 | 0.500 | **0.500** | 4 / 2 / **2** | 2 / **2** | MATCH |
| `single` | 1 | 1 | 0.000 | 0.000 | **0.000** | 0.000 | 0.000 | **0.000** | 0 / 0 / **0** | 0 / **0** | MATCH |
| `tie` | 3 | 2 | 2.667 | 3.333 | **2.000** | 2.667 | 1.333 | **2.000** | 4 / 4 / **4** | 4 / **2** | MATCH |
| `idle` | 2 | 2 | 0.000 | 0.000 | **0.000** | 0.000 | 0.000 | **0.000** | 0 / 0 / **0** | 1 / **1** | MATCH |
| `cpu10` | 10 | 4 | 46.700 | 65.300 | **37.100** | 46.700 | 13.100 | **35.900** | 95 / 99 / **95** | 34 / **10** | MATCH |
| `cpu100` | 100 | 4 | 368.280 | 494.240 | **259.330** | 368.280 | 134.200 | **259.280** | 786 / 868 / **809** | 308 / **101** | MATCH |
| `cpu1000` | 1000 | 4 | 3657.579 | 4877.698 | **2505.975** | 3657.579 | 1412.142 | **2505.967** | 7410 / 8645 / **7812** | 2984 / **1002** | MATCH |
| `interleaved` *(tự tạo)* | 10 | 4 | 43.000 | 24.100 | **15.000** | 43.000 | 9.500 | **8.600** | 76 / 60 / **60** | 26 / **12** | CUSTOM |
| `starvation_stress` *(tự tạo)* | 21 | 4 | 23.810 | 15.048 | **10.000** | 23.810 | 12.190 | **7.429** | 25 / 60 / **54** | 26 / **24** | CUSTOM |
| `equal_burst` *(tự tạo)* | 8 | 4 | 35.000 | 63.000 | **36.500** | 35.000 | 14.000 | **32.750** | 70 / 70 / **70** | 23 / **10** | CUSTOM |

### Nhận xét khi nào cải tiến có ích và khi nào chưa hiệu quả

- **Hiệu quả rõ rệt**: Trên nhóm tiến trình ngắn–dài xen kẽ (`interleaved`), RR-HRRN giảm `AvgWT` **65,1%** so với FCFS và **37,8%** so với RR, giảm `AvgRT` thấp hơn cả hai thuật toán gốc, giảm **53,8%** số lần đổi tiến trình so với RR và giữ `MaxWT` không tăng. Trên `cpu10`/`cpu100`/`cpu1000`, giảm `AvgWT` **20,6%–31,5%** so với FCFS và **43,2%–48,6%** so với RR, giảm **66%–70%** số lần đổi tiến trình so với RR, đồng thời giữ `MaxWT` luôn thấp hơn RR.
- **Chưa hiệu quả / đánh đổi**: Trên tập có thời lượng chạy bằng nhau (`equal_burst`), RR-HRRN (`36,5`) không tốt hơn FCFS (`35,0`) dù vẫn vượt xa RR (`63,0`); trên tập lớn đồng đều (`cpu100`, `cpu1000`), `AvgRT` của RR-HRRN cao hơn RR thuần; và thuật toán đòi hỏi biết/ước lượng trước `Burst`.
