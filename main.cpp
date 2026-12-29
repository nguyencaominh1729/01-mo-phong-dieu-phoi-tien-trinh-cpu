#include <iostream>
#include <fstream>  
#include <iomanip>
#include <string>
#include <vector>
#include <limits> // gioi han so nguyen

using namespace std;

// ============================================================================
// PHAN 1: KHAI BAO CAC CAU TRUC DU LIEU
// ============================================================================

// Thong tin dau vao cua mot tien trinh
struct Process {
    string pid;        // Ma tien trinh (vi du: P1, P2)
    long long arrival; // Thoi diem den (A >= 0)
    long long burst;   // Tong thoi gian can CPU (B > 0)
    int inputIndex;    // Thu tu xuat hien trong tep (de giu nguyen thu tu khi A bang nhau)
};

// Mot doan thuc thi tren bieu do Gantt
struct GanttSlice {
    string label;     // Ma tien trinh hoac "IDLE" khi CPU roi
    int processIndex; // -1 neu la CPU roi; >= 0 la chi so inputIndex cua tien trinh
    long long start;  // Moc bat dau
    long long end;    // Moc ket thuc

    GanttSlice(string lbl = "", int idx = -1, long long s = 0, long long e = 0) {
        label = lbl;
        processIndex = idx;
        start = s;
        end = e;
    }
};

// Bang chi so ket qua cho tung tien trinh sau khi dieu phoi
struct ProcessMetric {
    string pid;
    long long arrival;
    long long burst;
    long long firstRun;        // Thoi diem duoc chay lan dau
    long long completion;      // Thoi diem hoan thanh (CT)
    long long turnaround;      // Thoi gian luu lai trong he thong (TAT = CT - A)
    long long waiting;         // Thoi gian cho (WT = TAT - B)
    long long response;        // Thoi gian dap ung (RT = FirstRun - A)
    long long executedOnGantt; // Tong thoi gian chay tren Gantt (de kiem tra == Burst)
};

// Ket qua tong hop cua mot thuat toan dieu phoi
struct ScheduleResult {
    string algoName;              // Ten thuat toan (FCFS, RR, RR-HRRN)
    vector<GanttSlice> gantt;     // Danh sach cac doan tren bieu do Gantt
    vector<ProcessMetric> metrics;// Bang ket qua tung tien trinh (theo thu tu nhap)

    double avgWaiting;            // Thoi gian cho trung binh
    double avgResponse;           // Thoi gian dap ung trung binh
    double avgTurnaround;         // Thoi gian luu lai trung binh

    long long maxWaiting;         // Thoi gian cho lon nhat (kiem tra starvation)
    string maxWaitingPid;         // Ten tien trinh phai cho lau nhat

    long long makespan;           // Tong thoi gian hoan thanh toan bo lich
    long long totalBusy;          // Tong thoi gian CPU ban
    long long totalIdle;          // Tong thoi gian CPU roi
    long long contextSwitches;    // So lan doi giua 2 tien trinh KHAC nhau

    bool valid;                   // Ket qua kiem tra tinh dung dan (true = DAT)
    string verifyError;           // Thong bao loi neu kiem tra that bai
};

// ============================================================================
// PHAN 2: CAU TRUC HANG DOI LIEN KET TU CAI DAT (CHO ROUND ROBIN)
// ============================================================================

// Hang doi FIFO tu cai dat bang danh sach lien ket don (them/lay deu O(1))
class ReadyQueue {
private:
    struct Node {
        int value;
        Node* next;
        Node(int v) : value(v), next(NULL) {}
    };

    Node* head; // Con tro dau hang doi (noi lay ra)
    Node* tail; // Con tro cuoi hang doi (noi them vao)
    int count;  // So phan tu hien co

public:
    ReadyQueue() {
        head = NULL;
        tail = NULL;
        count = 0;
    }

    ~ReadyQueue() {
        clear();
    }

    // Them mot phan tu vao cuoi hang doi
    void push(int v) {
        Node* node = new Node(v);
        if (tail == NULL) {
            head = tail = node;
        } else {
            tail->next = node;
            tail = node;
        }
        count++;
    }

    // Lay gia tri o dau hang doi
    int front() const {
        return head->value;
    }

    // Xoa phan tu o dau hang doi
    void pop() {
        if (head == NULL) return;
        Node* temp = head;
        head = head->next;
        if (head == NULL) tail = NULL;
        delete temp;
        count--;
    }

    bool empty() const {
        return count == 0;
    }

    void clear() {
        while (head != NULL) {
            pop();
        }
    }
};

// ============================================================================
// PHAN 3: CAC HAM HO TRO CO BAN (XU LY CHUOI & SAP XEP ON DINH)
// ============================================================================

double absDouble(double x) {
    return (x < 0.0) ? -x : x;
}

long long minLL(long long a, long long b) {
    return (a < b) ? a : b;
}

// Xoa khoang trang hai dau va ky tu BOM UTF-8 (neu co)
string trimLine(const string& s) {
    int start = 0;
    if ((int)s.size() >= 3 &&
        (unsigned char)s[0] == 0xEF &&
        (unsigned char)s[1] == 0xBB &&
        (unsigned char)s[2] == 0xBF) {
        start = 3;
    }
    while (start < (int)s.size() &&
           (s[start] == ' ' || s[start] == '\t' || s[start] == '\r' || s[start] == '\n')) {
        start++;
    }
    int end = (int)s.size();
    while (end > start &&
           (s[end - 1] == ' ' || s[end - 1] == '\t' || s[end - 1] == '\r' || s[end - 1] == '\n')) {
        end--;
    }
    return s.substr(start, end - start);
}

// Tach mot dong thanh cac tu phan cach boi khoang trang
vector<string> splitWords(const string& line) {
    vector<string> words;
    string current = "";
    for (int i = 0; i < (int)line.size(); i++) {
        char c = line[i];
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
            if (!current.empty()) {
                words.push_back(current);
                current = "";
            }
        } else {
            current += c;
        }
    }
    if (!current.empty()) {
        words.push_back(current);
    }
    return words;
}

// Chuyen chuoi thanh so nguyen; tra ve false neu co ky tu la hoac so thap phan
bool parseInteger(const string& s, long long& outValue) {
    if (s.empty()) return false;
    int i = 0;
    bool isNegative = false;
    if (s[0] == '-') {
        isNegative = true;
        i = 1;
    } else if (s[0] == '+') {
        i = 1;
    }
    if (i >= (int)s.size()) return false;

    long long value = 0;
    for (; i < (int)s.size(); i++) {
        if (s[i] < '0' || s[i] > '9') return false;
        // kiem tra tran truoc phep nhan va cong.
        int digit = s[i] - '0';
        if (value > (numeric_limits<long long>::max() - digit) / 10) return false;
        value = value * 10 + (s[i] - '0');
    }
    outValue = isNegative ? -value : value;
    return true;
}

// Chuyen chuoi so thap phan (vi du "46.7") sang double (dung khi doc expected.csv)
double parseDouble(const string& s) {
    double result = 0.0;
    double fraction = 0.1;
    bool afterDot = false;
    for (int i = 0; i < (int)s.size(); i++) {
        if (s[i] == '.') {
            afterDot = true;
        } else if (s[i] >= '0' && s[i] <= '9') {
            if (!afterDot) {
                result = result * 10.0 + (s[i] - '0');
            } else {
                result += (s[i] - '0') * fraction;
                fraction *= 0.1;
            }
        }
    }
    return result;
}

// So sanh 2 tien trinh: uu tien thoi diem den nho hon; neu bang nhau giu thu tu trong file
bool comesBefore(const Process& a, const Process& b) {
    if (a.arrival != b.arrival) return a.arrival < b.arrival;
    return a.inputIndex < b.inputIndex;
}

// Sap xep tron (Merge Sort) on dinh O(n log n) - tu cai dat theo tinh than CTDL & GT
void mergeSortHelper(vector<Process>& arr, vector<Process>& temp, int left, int right) {
    if (left >= right) return;
    int mid = left + (right - left) / 2;
    mergeSortHelper(arr, temp, left, mid);
    mergeSortHelper(arr, temp, mid + 1, right);

    int i = left;
    int j = mid + 1;
    int k = left;
    while (i <= mid && j <= right) {
        if (comesBefore(arr[i], arr[j])) {
            temp[k++] = arr[i++];
        } else {
            temp[k++] = arr[j++];
        }
    }
    while (i <= mid) temp[k++] = arr[i++];
    while (j <= right) temp[k++] = arr[j++];

    for (int idx = left; idx <= right; idx++) {
        arr[idx] = temp[idx];
    }
}

vector<Process> sortByArrival(const vector<Process>& processes) {
    vector<Process> sorted = processes;
    if (sorted.size() <= 1) return sorted;
    vector<Process> temp(sorted.size());
    mergeSortHelper(sorted, temp, 0, (int)sorted.size() - 1);
    return sorted;
}

// ============================================================================
// PHAN 4: DOC VA KIEM TRA TINH HOP LE CUA DU LIEU DAU VAO
// ============================================================================

// Kiem tra ma tien trinh da ton tai trong danh sach chua
bool isDuplicatePid(const vector<Process>& list, const string& pid) {
    for (int i = 0; i < (int)list.size(); i++) {
        if (list[i].pid == pid) return true;
    }
    return false;
}

// Doc danh sach tien trinh tu tep (dinh dang: dong dau "n q", n dong sau "PID A B")
bool loadDatasetFromFile(const string& filePath,
                         vector<Process>& outProcesses,
                         long long& outQuantum,
                         string& errorMsg) {
    outProcesses.clear();
    outQuantum = 0;
    errorMsg = "";

    ifstream fin(filePath.c_str());
    if (!fin.is_open()) {
        errorMsg = "Khong the mo tep '" + filePath + "'.";
        return false;
    }

    string rawLine;
    int lineNo = 0;
    bool hasHeader = false;
    long long expectedN = 0;

    while (getline(fin, rawLine)) {
        lineNo++;
        string line = trimLine(rawLine);
        if (line.empty()) continue; // Bo qua dong trong

        vector<string> tokens = splitWords(line);

        // 1. Doc dong tieu de "n q"
        if (!hasHeader) {
            if ((int)tokens.size() != 2) {
                errorMsg = "Dong " + to_string(lineNo) + ": Tieu de phai gom dung 2 so nguyen 'n q'.";
                return false;
            }
            if (!parseInteger(tokens[0], expectedN) || !parseInteger(tokens[1], outQuantum)) {
                errorMsg = "Dong " + to_string(lineNo) + ": Gia tri n hoac q khong phai so nguyen.";
                return false;
            }
            if (expectedN <= 0) {
                errorMsg = "Dong " + to_string(lineNo) + ": So tien trinh n phai > 0.";
                return false;
            }
            if (outQuantum <= 0) {
                errorMsg = "Dong " + to_string(lineNo) + ": Luong tu thoi gian q phai > 0 (hien tai q = "
                           + to_string(outQuantum) + ").";
                return false;
            }
            hasHeader = true;
            continue;
        }

        // 2. Doc tung dong tien trinh "PID Arrival Burst"
        if ((int)tokens.size() != 3) {
            errorMsg = "Dong " + to_string(lineNo) + ": Moi dong phai gom dung 3 gia tri 'PID A B'.";
            return false;
        }

        Process p;
        p.pid = tokens[0];
        if (!parseInteger(tokens[1], p.arrival)) {
            errorMsg = "Dong " + to_string(lineNo) + ": Thoi diem den cua '" + p.pid + "' khong hop le.";
            return false;
        }
        if (!parseInteger(tokens[2], p.burst)) {
            errorMsg = "Dong " + to_string(lineNo) + ": Thoi luong chay cua '" + p.pid + "' khong hop le.";
            return false;
        }

        // Kiem tra cac rang buoc cua de bai
        if (isDuplicatePid(outProcesses, p.pid)) {
            errorMsg = "Dong " + to_string(lineNo) + ": Trung ma tien trinh '" + p.pid + "'.";
            return false;
        }
        if (p.arrival < 0) {
            errorMsg = "Dong " + to_string(lineNo) + ": Thoi diem den am tai '" + p.pid + "'.";
            return false;
        }
        if (p.burst <= 0) {
            errorMsg = "Dong " + to_string(lineNo) + ": Thoi luong chay phai > 0 tai '" + p.pid + "'.";
            return false;
        }

        p.inputIndex = (int)outProcesses.size();
        outProcesses.push_back(p);
    }

    if (!hasHeader) {
        errorMsg = "Tep du lieu rong.";
        return false;
    }
    if ((long long)outProcesses.size() != expectedN) {
        errorMsg = "So dong tien trinh (" + to_string(outProcesses.size())
                   + ") khong khop voi n khai bao (" + to_string(expectedN) + ").";
        return false;
    }

    return true;
}

// Nhap danh sach tien trinh moi tu ban phim (co kiem tra loi day du)
bool inputDatasetFromKeyboard(vector<Process>& outProcesses, long long& outQuantum) {
    string line;
    long long n = 0;

    cout << "Nhap so tien trinh n (> 0): ";
    if (!getline(cin, line) || !parseInteger(trimLine(line), n) || n <= 0) {
        cout << "[LOI] n phai la so nguyen duong.\n";
        return false;
    }

    cout << "Nhap luong tu thoi gian q (> 0): ";
    // chi cap nhat q khi toan bo du lieu hop le.
    long long tempQuantum = 0;
    if (!getline(cin, line) || !parseInteger(trimLine(line), tempQuantum) || tempQuantum <= 0) {
        cout << "[LOI] q phai la so nguyen duong.\n";
        return false;
    }

    vector<Process> temp;
    cout << "Nhap " << n << " dong theo mau: PID Arrival Burst (vi du: P1 0 5)\n";
    for (int i = 0; i < (int)n; i++) {
        cout << "  Tien trinh #" << (i + 1) << ": ";
        if (!getline(cin, line)) return false;
        vector<string> tokens = splitWords(trimLine(line));
        if ((int)tokens.size() != 3) {
            cout << "[LOI] Phai nhap dung 3 gia tri: PID Arrival Burst.\n";
            return false;
        }

        Process p;
        p.pid = tokens[0];
        if (!parseInteger(tokens[1], p.arrival) || !parseInteger(tokens[2], p.burst)) {
            cout << "[LOI] Arrival va Burst phai la so nguyen.\n";
            return false;
        }
        if (isDuplicatePid(temp, p.pid)) {
            cout << "[LOI] Trung ma tien trinh '" << p.pid << "'.\n";
            return false;
        }
        if (p.arrival < 0 || p.burst <= 0) {
            cout << "[LOI] Yeu cau Arrival >= 0 va Burst > 0.\n";
            return false;
        }
        p.inputIndex = i;
        temp.push_back(p);
    }

    outQuantum = tempQuantum; // ghi nhan q sau khi nhap thanh cong.
    outProcesses = temp;
    cout << "Da nhap thanh cong " << n << " tien trinh (q = " << outQuantum << ").\n";
    return true;
}

// ============================================================================
// PHAN 5: BA THUAT TOAN DIEU PHOI & HAM KIEM TRA TINH DUNG DAN
// ============================================================================

// Kiem tra tinh dung dan cua lich chay:
// 1. Bieu do Gantt lien tuc tu 0, khong chong lan
// 2. Moi tien trinh khong chay truoc thoi diem den
// 3. Tong thoi gian chay tren Gantt cua moi tien trinh == Burst ban dau
// 4. Cac cong thuc TAT == WT + B, WT >= 0, RT >= 0, RT <= WT deu dung
void verifySchedule(const vector<Process>& processes, ScheduleResult& result, bool isFCFS) {
    int n = (int)processes.size();
    result.valid = true;
    result.verifyError = "";

    vector<long long> sumGantt(n, 0);
    long long expectedTime = 0;

    for (int i = 0; i < (int)result.gantt.size(); i++) {
        const GanttSlice& s = result.gantt[i];
        if (s.start != expectedTime || s.end <= s.start) {
            result.valid = false;
            result.verifyError = "Bieu do Gantt bi gian doan hoac chong lan.";
            return;
        }
        expectedTime = s.end;

        if (s.processIndex >= 0) {
            if (s.start < processes[s.processIndex].arrival) {
                result.valid = false;
                result.verifyError = "Tien trinh " + processes[s.processIndex].pid + " chay truoc khi den.";
                return;
            }
            sumGantt[s.processIndex] += (s.end - s.start);
        }
    }

    for (int i = 0; i < n; i++) {
        const ProcessMetric& m = result.metrics[i];
        if (sumGantt[i] != processes[i].burst) {
            result.valid = false;
            result.verifyError = "Tong thoi gian chay cua " + m.pid + " khong bang Burst ban dau.";
            return;
        }
        if (m.waiting < 0 || m.response < 0 || m.turnaround != m.waiting + m.burst || m.response > m.waiting) {
            result.valid = false;
            result.verifyError = "Sai cong thuc chi so thoi gian tai " + m.pid + ".";
            return;
        }
        if (isFCFS && m.response != m.waiting) {
            result.valid = false;
            result.verifyError = "FCFS phai co Response == Waiting tai " + m.pid + ".";
            return;
        }
    }
}

// Tinh toan toan bo chi so trung binh, cuc dai va ghi vao ScheduleResult
void computeSummary(const vector<Process>& processes,
                    const vector<long long>& firstRun,
                    const vector<long long>& completion,
                    ScheduleResult& result) {
    int n = (int)processes.size();
    result.metrics.resize(n);

    // Dem tong thoi luong moi tien trinh da chay tren bieu do Gantt
    vector<long long> ganttSum(n, 0);
    result.totalBusy = 0;
    result.totalIdle = 0;

    for (int i = 0; i < (int)result.gantt.size(); i++) {
        long long dur = result.gantt[i].end - result.gantt[i].start;
        if (result.gantt[i].processIndex < 0) {
            result.totalIdle += dur;
        } else {
            result.totalBusy += dur;
            ganttSum[result.gantt[i].processIndex] += dur;
        }
    }

    long double sumW = 0, sumR = 0, sumTAT = 0; // tranh tran tong chi so.
    result.maxWaiting = -1;
    result.maxWaitingPid = "";

    for (int i = 0; i < n; i++) {
        ProcessMetric m;
        m.pid = processes[i].pid;
        m.arrival = processes[i].arrival;
        m.burst = processes[i].burst;
        m.firstRun = firstRun[i];
        m.completion = completion[i];
        m.turnaround = m.completion - m.arrival;
        m.waiting = m.turnaround - m.burst;
        m.response = m.firstRun - m.arrival;
        m.executedOnGantt = ganttSum[i];

        sumW += m.waiting;
        sumR += m.response;
        sumTAT += m.turnaround;

        if (m.waiting > result.maxWaiting) {
            result.maxWaiting = m.waiting;
            result.maxWaitingPid = m.pid;
        }
        result.metrics[i] = m;
    }

    result.avgWaiting = (double)sumW / n;
    result.avgResponse = (double)sumR / n;
    result.avgTurnaround = (double)sumTAT / n;
    result.makespan = result.gantt.empty() ? 0 : result.gantt.back().end;
}

// bao ve cac ham dieu phoi khi duoc goi truc tiep.
bool validSimulationInput(const vector<Process>& processes, long long q, string& error) {
    if (processes.empty() || q <= 0) {
        error = "Danh sach rong hoac q khong duong.";
        return false;
    }
    long long total = 0, maxArrival = 0;
    const long long limit = numeric_limits<long long>::max();
    for (int i = 0; i < (int)processes.size(); ++i) {
        const Process& p = processes[i];
        if (p.inputIndex != i || p.arrival < 0 || p.burst <= 0 || total > limit - p.burst) {
            error = "Du lieu hoac tong thoi gian khong hop le.";
            return false;
        }
        total += p.burst;
        if (p.arrival > maxArrival) maxArrival = p.arrival;
    }
    if (maxArrival > limit - total) {
        error = "Moc thoi gian vuot gioi han long long.";
        return false;
    }
    return true;
}

ScheduleResult invalidSchedule(const string& name, const string& error) {
    ScheduleResult r{};
    r.algoName = name;
    r.valid = false;
    r.verifyError = error;
    return r;
}

// ----------------------------------------------------------------------------
// THUAT TOAN 1: FCFS (First-Come, First-Served)
// Phuc vu theo thu tu den (neu bang nhau giu thu tu file) va chay den khi xong
// ----------------------------------------------------------------------------
ScheduleResult runFCFS(const vector<Process>& processes) {
    // ngan du lieu rong, q sai va tran thoi gian.
    string inputError;
    if (!validSimulationInput(processes, 1, inputError)) return invalidSchedule("FCFS", inputError);
    int n = (int)processes.size();
    vector<Process> sorted = sortByArrival(processes);

    ScheduleResult res;
    res.algoName = "FCFS";
    res.contextSwitches = 0;

    vector<long long> firstRun(n, -1);
    vector<long long> completion(n, 0);

    long long currentTime = 0;
    int lastPidIndex = -1;

    for (int i = 0; i < n; i++) {
        const Process& p = sorted[i];

        // Neu chua co tien trinh nao san sang -> CPU roi den khi p xuat hien
        if (currentTime < p.arrival) {
            res.gantt.push_back(GanttSlice("IDLE", -1, currentTime, p.arrival));
            currentTime = p.arrival;
        }

        // Dem so lan doi sang tien trinh khac
        if (lastPidIndex != -1 && lastPidIndex != p.inputIndex) {
            res.contextSwitches++;
        }

        // Chay tien trinh p lien tuc den khi hoan thanh
        firstRun[p.inputIndex] = currentTime;
        long long finishTime = currentTime + p.burst;
        completion[p.inputIndex] = finishTime;
        res.gantt.push_back(GanttSlice(p.pid, p.inputIndex, currentTime, finishTime));

        currentTime = finishTime;
        lastPidIndex = p.inputIndex;
    }

    computeSummary(processes, firstRun, completion, res);
    verifySchedule(processes, res, true);
    return res;
}

// ----------------------------------------------------------------------------
// THUAT TOAN 2: ROUND ROBIN (RR)
// Dung ReadyQueue tu cai dat; moi luot cap toi da q don vi thoi gian.
// Quy uoc quan trong: tien trinh moi den (arrival <= currentTime) duoc dua vao
// cuoi hang doi TRUOC khi dua tien trinh vua het luot quay lai cuoi hang doi.
// ----------------------------------------------------------------------------
ScheduleResult runRoundRobin(const vector<Process>& processes, long long q) {
    // ngan du lieu rong, q sai va tran thoi gian.
    string inputError;
    if (!validSimulationInput(processes, q, inputError)) return invalidSchedule("Round Robin", inputError);
    int n = (int)processes.size();
    vector<Process> sorted = sortByArrival(processes);

    ScheduleResult res;
    res.algoName = "Round Robin (q=" + to_string(q) + ")";
    res.contextSwitches = 0;

    vector<long long> remaining(n);
    for (int i = 0; i < n; i++) remaining[i] = sorted[i].burst;

    vector<long long> firstRun(n, -1);
    vector<long long> completion(n, 0);

    ReadyQueue readyQueue;
    int nextArrival = 0; // Chi so tien trinh tiep theo chua vao hang doi
    int completed = 0;
    long long currentTime = 0;
    int lastPidIndex = -1;

    while (completed < n) {
        // Neu hang doi rong -> nhay thoi gian den tien trinh ke tiep (ghi nhan IDLE)
        if (readyQueue.empty()) {
            if (currentTime < sorted[nextArrival].arrival) {
                res.gantt.push_back(GanttSlice("IDLE", -1, currentTime, sorted[nextArrival].arrival));
                currentTime = sorted[nextArrival].arrival;
            }
            while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
                readyQueue.push(nextArrival);
                nextArrival++;
            }
        }

        // Lay tien trinh o dau hang doi de chay mot luot
        int cur = readyQueue.front();
        readyQueue.pop();
        const Process& p = sorted[cur];

        if (lastPidIndex != -1 && lastPidIndex != p.inputIndex) {
            res.contextSwitches++;
        }
        if (firstRun[p.inputIndex] == -1) {
            firstRun[p.inputIndex] = currentTime; // Luu thoi diem chay lan dau
        }

        long long runTime = minLL(q, remaining[cur]);
        res.gantt.push_back(GanttSlice(p.pid, p.inputIndex, currentTime, currentTime + runTime));

        currentTime += runTime;
        remaining[cur] -= runTime;
        lastPidIndex = p.inputIndex;

        // Dua cac tien trinh moi den trong luc chay (ke ca dung moc currentTime) vao hang doi TRUOC
        while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
            readyQueue.push(nextArrival);
            nextArrival++;
        }

        // Neu tien trinh hien tai chua xong thi xep lai vao cuoi hang doi
        if (remaining[cur] > 0) {
            readyQueue.push(cur);
        } else {
            completed++;
            completion[p.inputIndex] = currentTime;
        }
    }

    computeSummary(processes, firstRun, completion, res);
    verifySchedule(processes, res, false);
    return res;
}

// ----------------------------------------------------------------------------
// THUAT TOAN 3 (CAI TIEN): RR-HRRN (Highest Response Ratio Round Robin)
// Giu chia luot theo luong tu q nhu RR (tranh hieu ung doan tau cua FCFS),
// nhung chon tien trinh san sang co ty so dap ung dong lon nhat:
//      R_i(t) = (W_i(t) + rem_i) / rem_i = 1 + W_i(t) / rem_i
// Trong do W_i(t) = (t - arrival) - (burst - rem_i) la thoi gian cho tich luy.
// - Tien trinh ngan (rem nho) co R cao -> hoan thanh som -> giam Avg WT manh.
// - Tien trinh dai cho lau co W tang lien tuc -> R tang -> chong doi CPU (aging).
// ----------------------------------------------------------------------------
bool isBetterHRRN(const Process& pA, long long remA,
                  const Process& pB, long long remB,
                  long long currentTime) {
    long long waitA = (currentTime - pA.arrival) - (pA.burst - remA);
    long long waitB = (currentTime - pB.arrival) - (pB.burst - remB);

    // So sanh waitA / remA > waitB / remB bang nhan cheo so nguyen chinh xac
    // dung long double de tranh tran phep nhan long long.
    long double lhs = (long double)waitA * remB;
    long double rhs = (long double)waitB * remA;
    if (lhs != rhs) return lhs > rhs;

    // Neu ty so bang nhau: uu tien rem nho hon -> den som hon -> thu tu file
    if (remA != remB) return remA < remB;
    if (pA.arrival != pB.arrival) return pA.arrival < pB.arrival;
    return pA.inputIndex < pB.inputIndex;
}

ScheduleResult runRRHRRN(const vector<Process>& processes, long long q) {
    // ngan du lieu rong, q sai va tran thoi gian.
    string inputError;
    if (!validSimulationInput(processes, q, inputError)) return invalidSchedule("RR-HRRN", inputError);
    int n = (int)processes.size();
    vector<Process> sorted = sortByArrival(processes);

    ScheduleResult res;
    res.algoName = "RR-HRRN (q=" + to_string(q) + ")";
    res.contextSwitches = 0;

    vector<long long> remaining(n);
    for (int i = 0; i < n; i++) remaining[i] = sorted[i].burst;

    vector<long long> firstRun(n, -1);
    vector<long long> completion(n, 0);

    vector<int> readyList; // Danh sach cac tien trinh dang san sang
    int nextArrival = 0;
    int completed = 0;
    long long currentTime = 0;
    int lastPidIndex = -1;

    while (completed < n) {
        // Neu chua co tien trinh san sang -> CPU roi den luc tien trinh tiep theo den
        if (readyList.empty()) {
            if (currentTime < sorted[nextArrival].arrival) {
                res.gantt.push_back(GanttSlice("IDLE", -1, currentTime, sorted[nextArrival].arrival));
                currentTime = sorted[nextArrival].arrival;
            }
            while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
                readyList.push_back(nextArrival);
                nextArrival++;
            }
        }

        // Tim tien trinh co ty so dap ung R(t) lon nhat trong danh sach san sang
        int bestPos = 0;
        for (int i = 1; i < (int)readyList.size(); i++) {
            int cand = readyList[i];
            int best = readyList[bestPos];
            if (isBetterHRRN(sorted[cand], remaining[cand], sorted[best], remaining[best], currentTime)) {
                bestPos = i;
            }
        }

        // Lay tien trinh duoc chon ra khoi danh sach san sang
        int cur = readyList[bestPos];
        readyList[bestPos] = readyList.back();
        readyList.pop_back();
        const Process& p = sorted[cur];

        if (lastPidIndex != -1 && lastPidIndex != p.inputIndex) {
            res.contextSwitches++;
        }
        if (firstRun[p.inputIndex] == -1) {
            firstRun[p.inputIndex] = currentTime;
        }

        // Chay toi da 1 luong tu q
        long long runTime = minLL(q, remaining[cur]);
        res.gantt.push_back(GanttSlice(p.pid, p.inputIndex, currentTime, currentTime + runTime));

        currentTime += runTime;
        remaining[cur] -= runTime;
        lastPidIndex = p.inputIndex;

        // Them cac tien trinh moi den tinh den thoi diem currentTime
        while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
            readyList.push_back(nextArrival);
            nextArrival++;
        }

        // Neu chua xong thi dua lai vao danh sach san sang
        if (remaining[cur] > 0) {
            readyList.push_back(cur);
        } else {
            completed++;
            completion[p.inputIndex] = currentTime;
        }
    }

    computeSummary(processes, firstRun, completion, res);
    verifySchedule(processes, res, false);
    return res;
}

// ============================================================================
// PHAN 6: HIEN THI BIEU DO GANTT, BANG CHI SO VA PHAN TICH SO SANH
// ============================================================================

// Can giua chuoi trong o do rong width (de ve bieu do Gantt dep)
string centerString(const string& text, int width) {
    if ((int)text.size() >= width) return text.substr(0, width);
    int leftPad = (width - (int)text.size()) / 2;
    int rightPad = width - (int)text.size() - leftPad;
    return string(leftPad, ' ') + text + string(rightPad, ' ');
}

// tuy chon hien thi toan bo qua menu hoac --full.
bool showFullOutput = false;

// Ve mot khoang cac doan Gantt [beginIdx, endIdx), toi da 8 doan mot hang
void printGanttBlock(const vector<GanttSlice>& gantt, int beginIdx, int endIdx) {
    const int PER_ROW = 8;
    for (int row = beginIdx; row < endIdx; row += PER_ROW) {
        int rowEnd = (row + PER_ROW < endIdx) ? (row + PER_ROW) : endIdx;
        vector<int> widths;

        for (int i = row; i < rowEnd; i++) {
            string lbl = (gantt[i].processIndex < 0) ? "[IDLE]" : gantt[i].label;
            int w = 8;
            if ((int)lbl.size() + 2 > w) w = (int)lbl.size() + 2;
            string endStr = to_string(gantt[i].end);
            if ((int)endStr.size() + 2 > w) w = (int)endStr.size() + 2;
            widths.push_back(w);
        }

        // Vien tren
        cout << "  +";
        for (int i = 0; i < (int)widths.size(); i++) cout << string(widths[i], '-') << "+";
        cout << "\n";

        // Ten tien trinh / [IDLE]
        cout << "  |";
        for (int i = 0; i < (int)widths.size(); i++) {
            const GanttSlice& s = gantt[row + i];
            string lbl = (s.processIndex < 0) ? "[IDLE]" : s.label;
            cout << centerString(lbl, widths[i]) << "|";
        }
        cout << "\n";

        // Vien duoi
        cout << "  +";
        for (int i = 0; i < (int)widths.size(); i++) cout << string(widths[i], '-') << "+";
        cout << "\n";

        // Moc thoi gian ben duoi tung vach ngan
        string line = "  " + to_string(gantt[row].start);
        int col = 2;
        for (int i = 0; i < (int)widths.size(); i++) {
            col += widths[i] + 1;
            string mark = to_string(gantt[row + i].end);
            while ((int)line.size() < col) line += ' ';
            if ((int)line.size() > col) line += ' ';
            line += mark;
        }
        cout << line << "\n";
    }
}

void printGanttChart(const ScheduleResult& res) {
    cout << "\n[Bieu do Gantt] " << res.algoName
         << " | Tong doan: " << res.gantt.size()
         << " | Doi tien trinh: " << res.contextSwitches
         << " | CPU ban: " << res.totalBusy
         << " | CPU roi: " << res.totalIdle << "\n";

    int total = (int)res.gantt.size();
    if (showFullOutput || total <= 24) { // cho phep in day du.
        printGanttBlock(res.gantt, 0, total);
    } else {
        printGanttBlock(res.gantt, 0, 10);
        cout << "  ... (da an " << (total - 16) << " doan o giua cho de nhin) ...\n";
        printGanttBlock(res.gantt, total - 6, total);
    }
}

// In bang chi so cho tung tien trinh
void printProcessTable(const ScheduleResult& res) {
    cout << "\n[Bang chi so tien trinh] " << res.algoName << "\n";
    cout << "  "
         << left << setw(10) << "PID"
         << right << setw(8) << "Arrival"
         << setw(8) << "Burst"
         << setw(10) << "FirstRun"
         << setw(12) << "Completion"
         << setw(12) << "Turnaround"
         << setw(10) << "Waiting"
         << setw(10) << "Response"
         << setw(10) << "GanttSum"
         << setw(8) << "Check" << "\n";
    cout << "  " << string(98, '-') << "\n";

    int n = (int)res.metrics.size();
    for (int i = 0; i < n; i++) {
        // Neu qua 25 tien trinh thi chi in 10 dong dau va 5 dong cuoi
        if (!showFullOutput && n > 25 && i == 10) { // cho phep in day du.
            cout << "  ... (da an " << (n - 15) << " tien trinh o giua) ...\n";
            i = n - 5;
        }
        const ProcessMetric& m = res.metrics[i];
        cout << "  "
             << left << setw(10) << m.pid
             << right << setw(8) << m.arrival
             << setw(8) << m.burst
             << setw(10) << m.firstRun
             << setw(12) << m.completion
             << setw(12) << m.turnaround
             << setw(10) << m.waiting
             << setw(10) << m.response
             << setw(10) << m.executedOnGantt
             << setw(8) << (m.executedOnGantt == m.burst ? "OK" : "LOI") << "\n";
    }

    cout << "  " << string(98, '-') << "\n";
    cout << fixed << setprecision(3);
    cout << "  Trung binh: Avg WT = " << res.avgWaiting
         << " | Avg RT = " << res.avgResponse
         << " | Avg TAT = " << res.avgTurnaround << "\n";
    cout << "  Cho lau nhat: Max WT = " << res.maxWaiting << " (" << res.maxWaitingPid << ")"
         << " | Kiem tra tong thoi gian chay: " << (res.valid ? "DAT (PASS)" : ("LOI: " + res.verifyError)) << "\n";
}

// In bang so sanh nhieu ket qua thuat toan (dung chung cho so sanh 3 thuat toan & da luong tu)
void printComparisonTable(const string& title, const vector<ScheduleResult>& list) {
    cout << "\n==================================================================================================\n";
    cout << title << "\n";
    cout << "==================================================================================================\n";
    cout << "  "
         << left << setw(22) << "Thuat toan"
         << right << setw(12) << "Avg WT"
         << setw(12) << "Avg RT"
         << setw(12) << "Avg TAT"
         << setw(18) << "Max WT (PID)"
         << setw(12) << "Switches"
         << setw(10) << "Kiem tra" << "\n";
    cout << "  " << string(96, '-') << "\n";

    cout << fixed << setprecision(3);
    for (int i = 0; i < (int)list.size(); i++) {
        const ScheduleResult& r = list[i];
        string maxCell = to_string(r.maxWaiting) + " (" + r.maxWaitingPid + ")";
        cout << "  "
             << left << setw(22) << r.algoName
             << right << setw(12) << r.avgWaiting
             << setw(12) << r.avgResponse
             << setw(12) << r.avgTurnaround
             << setw(18) << maxCell
             << setw(12) << r.contextSwitches
             << setw(10) << (r.valid ? "PASS" : "FAIL") << "\n";
    }
    cout << "  " << string(96, '-') << "\n";
    // neu co bo ba FCFS, RR, RR-HRRN thi bao thay doi cua cai tien.
    if (list.size() == 3 && list[0].algoName == "FCFS" &&
        list[1].valid && list[2].valid) {
        const ScheduleResult& rr = list[1];
        const ScheduleResult& imp = list[2];
        cout << "  RR-HRRN so voi RR: Avg WT " << (imp.avgWaiting - rr.avgWaiting)
             << " | Avg RT " << (imp.avgResponse - rr.avgResponse)
             << " | Max WT " << (imp.maxWaiting - rr.maxWaiting)
             << " | Switches " << (imp.contextSwitches - rr.contextSwitches) << "\n";
        if (rr.avgWaiting > 0)
            cout << "  Giam Avg WT (%) = " << 100.0 * (rr.avgWaiting - imp.avgWaiting) / rr.avgWaiting << "\n";
        else cout << "  Khong tinh % vi Avg WT cua RR bang 0.\n";
        cout << "  PID cho lau nhat: RR " << rr.maxWaitingPid << " | RR-HRRN " << imp.maxWaitingPid << "\n";
    }
}

// Phan tich tien trinh nao duoc phuc vu som hon / cho lau hon khi chuyen tu FCFS sang RR
void printFcfsVsRrDiff(const ScheduleResult& fcfs, const ScheduleResult& rr) {
    int n = (int)fcfs.metrics.size();
    vector<string> servedEarlier;
    vector<string> waitedLonger;
    vector<string> waitedShorter;

    for (int i = 0; i < n; i++) {
        const ProcessMetric& f = fcfs.metrics[i];
        const ProcessMetric& r = rr.metrics[i];
        if (r.firstRun < f.firstRun) {
            servedEarlier.push_back(f.pid + " (" + to_string(f.firstRun) + "->" + to_string(r.firstRun) + ")");
        }
        if (r.waiting > f.waiting) {
            waitedLonger.push_back(f.pid + " (+" + to_string(r.waiting - f.waiting) + ")");
        } else if (r.waiting < f.waiting) {
            waitedShorter.push_back(f.pid + " (" + to_string(r.waiting - f.waiting) + ")");
        }
    }

    cout << "\n[Phan tich chuyen tu FCFS sang " << rr.algoName << "]\n";
    cout << "  - Duoc phuc vu lan dau SOM HON (" << servedEarlier.size() << " tien trinh): ";
    if (servedEarlier.empty()) cout << "(khong co)";
    for (int i = 0; i < (int)servedEarlier.size() && i < 8; i++) {
        if (i > 0) cout << ", ";
        cout << servedEarlier[i];
    }
    if ((int)servedEarlier.size() > 8) cout << ", ...";
    cout << "\n";

    cout << "  - Phai CHO LAU HON (" << waitedLonger.size() << " tien trinh): ";
    if (waitedLonger.empty()) cout << "(khong co)";
    for (int i = 0; i < (int)waitedLonger.size() && i < 8; i++) {
        if (i > 0) cout << ", ";
        cout << waitedLonger[i];
    }
    if ((int)waitedLonger.size() > 8) cout << ", ...";
    cout << "\n";

    cout << "  - Duoc CHO IT HON (" << waitedShorter.size() << " tien trinh): ";
    if (waitedShorter.empty()) cout << "(khong co)";
    for (int i = 0; i < (int)waitedShorter.size() && i < 8; i++) {
        if (i > 0) cout << ", ";
        cout << waitedShorter[i];
    }
    if ((int)waitedShorter.size() > 8) cout << ", ...";
    cout << "\n";
}

// Chay thu nhieu gia tri luong tu q tren cung bo du lieu
void runMultiQuantum(const vector<Process>& processes, const vector<long long>& qList) {
    vector<ScheduleResult> results;
    results.push_back(runFCFS(processes));
    for (int i = 0; i < (int)qList.size(); i++) {
        results.push_back(runRoundRobin(processes, qList[i]));
        results.push_back(runRRHRRN(processes, qList[i]));
    }
    printComparisonTable("DANH GIA DA LUONG TU (SO SANH NHIEU GIA TRI q)", results);
}

// ============================================================================
// PHAN 7: KIEM THU TOAN BO DATASET 01_CPU VA BO TU XAY DUNG
// ============================================================================

struct ExpectedCase {
    string name;
    double fcfsW;
    double rrW;
};

// Doc tep 01_CPU/expected.csv de doi chieu ket qua
vector<ExpectedCase> loadExpectedCsv(const string& csvPath) {
    vector<ExpectedCase> list;
    ifstream fin(csvPath.c_str());
    if (!fin.is_open()) return list;

    string line;
    getline(fin, line); // Bo qua dong tieu de
    while (getline(fin, line)) {
        line = trimLine(line);
        if (line.empty()) continue;

        int p1 = (int)line.find(',');
        int p2 = (int)line.find(',', p1 + 1);
        if (p1 == -1 || p2 == -1) continue;

        ExpectedCase ec;
        ec.name = line.substr(0, p1);
        ec.fcfsW = parseDouble(line.substr(p1 + 1, p2 - p1 - 1));
        ec.rrW = parseDouble(line.substr(p2 + 1));
        list.push_back(ec);
    }
    return list;
}

// ket qua tham chieu cho ba ca tu tao (tong WT, tong RT, max WT, switches).
// Chi ap dung cho cac tep custom_cases di kem, thay du lieu thi can tinh lai.
struct CustomExpected {
    string name;
    long long values[3][4];
};
const CustomExpected customExpected[] = {
        {"interleaved", {{430, 430, 76, 9}, {241, 95, 60, 26}, {150, 86, 60, 12}}},
        {"starvation_stress", {{500, 500, 25, 20}, {316, 256, 60, 26}, {210, 156, 54, 24}}},
        {"equal_burst", {{280, 280, 70, 7}, {504, 112, 70, 23}, {292, 262, 70, 10}}}
};

// doi chieu chi so thuc te voi gia tri mong doi doc lap.
bool matchesCustom(const ScheduleResult& r, const long long expected[4]) {
    long double w = 0, response = 0;
    for (int i = 0; i < (int)r.metrics.size(); ++i) {
        w += r.metrics[i].waiting;
        response += r.metrics[i].response;
    }
    return r.valid && w == expected[0] && response == expected[1]
        && r.maxWaiting == expected[2] && r.contextSwitches == expected[3];
}

// Chay kiem thu toan bo 01_CPU (doi chieu expected.csv) va cac bo tu xay dung
int runAllTests() {
    vector<ExpectedCase> expectedList = loadExpectedCsv("01_CPU/expected.csv");
    // khong cho PASS neu thieu expected.csv hoac danh sach rong.
    bool allPass = !expectedList.empty();
    if (!allPass) cout << "[FAIL] Thieu hoac rong 01_CPU/expected.csv.\n";

    cout << "\n========================================================================================================================\n";
    cout << "BANG KIEM THU & SO SANH 3 THUAT TOAN TREN 01_CPU VA BO TU XAY DUNG\n";
    cout << "========================================================================================================================\n";
    cout << "  "
         << left << setw(18) << "Bo du lieu"
         << right << setw(5) << "n"
         << setw(4) << "q"
         << setw(11) << "FCFS WT"
         << setw(11) << "RR WT"
         << setw(11) << "Imp WT"
         << setw(11) << "FCFS RT"
         << setw(11) << "RR RT"
         << setw(11) << "Imp RT"
         << setw(12) << "MaxR/I"
         << setw(12) << "SwR/SwI"
         << setw(9) << "KetQua" << "\n";
    cout << "  " << string(124, '-') << "\n";

    // 1. Kiem thu 7 bo du lieu chuan trong 01_CPU va doi chieu expected.csv
    for (int i = 0; i < (int)expectedList.size(); i++) {
        string path = "01_CPU/" + expectedList[i].name + ".txt";
        vector<Process> procs;
        long long q = 0;
        string err;

        if (!loadDatasetFromFile(path, procs, q, err)) {
            cout << "  [FAIL] Khong doc duoc " << path << ": " << err << "\n";
            allPass = false;
            continue;
        }

        ScheduleResult fcfs = runFCFS(procs);
        ScheduleResult rr = runRoundRobin(procs, q);
        ScheduleResult imp = runRRHRRN(procs, q);

        bool match = (absDouble(fcfs.avgWaiting - expectedList[i].fcfsW) < 1e-9) &&
                     (absDouble(rr.avgWaiting - expectedList[i].rrW) < 1e-9) &&
                     fcfs.valid && rr.valid && imp.valid;
        if (!match) allPass = false;

        string maxPair = to_string(rr.maxWaiting) + "/" + to_string(imp.maxWaiting);
        string swPair = to_string(rr.contextSwitches) + "/" + to_string(imp.contextSwitches);

        cout << "  "
             << left << setw(18) << expectedList[i].name
             << right << setw(5) << procs.size()
             << setw(4) << q
             << fixed << setprecision(3)
             << setw(11) << fcfs.avgWaiting
             << setw(11) << rr.avgWaiting
             << setw(11) << imp.avgWaiting
             << setw(11) << fcfs.avgResponse
             << setw(11) << rr.avgResponse
             << setw(11) << imp.avgResponse
             << setw(12) << maxPair
             << setw(12) << swPair
             << setw(9) << (match ? "MATCH" : "FAIL") << "\n";
    }

    // 2. Kiem thu 3 bo tu xay dung (ngan-dai xen ke, chong starvation, burst bang nhau)
    vector<string> customNames = {"interleaved", "starvation_stress", "equal_burst"};
    for (int i = 0; i < (int)customNames.size(); i++) {
        string path = "tests/custom_cases/" + customNames[i] + ".txt";
        vector<Process> procs;
        long long q = 0;
        string err;
        // file tu tao bi thieu phai duoc bao loi.
        if (!loadDatasetFromFile(path, procs, q, err)) {
            cout << "  [FAIL] " << path << ": " << err << "\n";
            allPass = false;
            continue;
        }

        ScheduleResult fcfs = runFCFS(procs);
        ScheduleResult rr = runRoundRobin(procs, q);
        ScheduleResult imp = runRRHRRN(procs, q);
        // so sanh ket qua mong doi va thuc te cho tung thuat toan.
        bool ok = matchesCustom(fcfs, customExpected[i].values[0])
               && matchesCustom(rr, customExpected[i].values[1])
               && matchesCustom(imp, customExpected[i].values[2]);
        cout << "\n  [Doi chieu " << customExpected[i].name << "] WTsum/RTsum/MaxWT/Switches\n";
        const ScheduleResult* actual[3] = {&fcfs, &rr, &imp};
        for (int a = 0; a < 3; ++a) {
            long double w = 0, rt = 0;
            for (const ProcessMetric& m : actual[a]->metrics) { w += m.waiting; rt += m.response; }
            const long long* e = customExpected[i].values[a];
            cout << "  " << actual[a]->algoName << " Mong doi " << e[0] << "/" << e[1]
                 << "/" << e[2] << "/" << e[3] << " | Thuc te " << w << "/" << rt
                 << "/" << actual[a]->maxWaiting << "/" << actual[a]->contextSwitches << "\n";
        }
        if (!ok) allPass = false;

        string maxPair = to_string(rr.maxWaiting) + "/" + to_string(imp.maxWaiting);
        string swPair = to_string(rr.contextSwitches) + "/" + to_string(imp.contextSwitches);

        cout << "  "
             << left << setw(18) << customNames[i]
             << right << setw(5) << procs.size()
             << setw(4) << q
             << fixed << setprecision(3)
             << setw(11) << fcfs.avgWaiting
             << setw(11) << rr.avgWaiting
             << setw(11) << imp.avgWaiting
             << setw(11) << fcfs.avgResponse
             << setw(11) << rr.avgResponse
             << setw(11) << imp.avgResponse
             << setw(12) << maxPair
             << setw(12) << swPair
             << setw(9) << (ok ? "PASS" : "FAIL") << "\n";
    }
    cout << "  " << string(124, '-') << "\n";

    // 3. Kiem tra tu choi cac tep du lieu loi
    vector<string> invalidPaths = {
        "01_CPU/invalid.txt",
        "tests/custom_cases/err_dup_pid.txt",
        "tests/custom_cases/err_neg_arrival.txt",
        "tests/custom_cases/err_zero_burst.txt",
        "tests/custom_cases/err_neg_quantum.txt",
        "tests/custom_cases/err_missing_rows.txt"
    };

    cout << "\n[Kiem tra tu choi du lieu loi]\n";
    for (int i = 0; i < (int)invalidPaths.size(); i++) {
        vector<Process> procs;
        long long q = 0;
        string err;
        // phan biet file khong ton tai voi du lieu sai.
        ifstream checkFile(invalidPaths[i].c_str());
        if (!checkFile.is_open()) {
            cout << "  [MISSING] " << invalidPaths[i] << "\n";
            allPass = false;
            continue;
        }
        checkFile.close();
        bool loaded = loadDatasetFromFile(invalidPaths[i], procs, q, err);
        if (!loaded) {
            cout << "  [PASS - TU CHOI] " << invalidPaths[i] << " -> " << err << "\n";
        } else {
            cout << "  [FAIL - KHONG TU CHOI] " << invalidPaths[i] << "\n";
            allPass = false;
        }
    }

    // 4. Danh gia da luong tu (q = 2, 4, 8) tren cpu10 va interleaved
    vector<long long> qSweep = {2, 4, 8};
    vector<Process> procs;
    long long qFile = 0;
    string err;
    // file danh gia luong tu bi thieu cung duoc tinh la loi.
    if (!loadDatasetFromFile("01_CPU/cpu10.txt", procs, qFile, err)) {
        cout << "[FAIL] cpu10: " << err << "\n"; allPass = false;
    } else {
        cout << "\n--- Da luong tu tren 01_CPU/cpu10.txt ---";
        runMultiQuantum(procs, qSweep);
    }
    // bao loi neu thieu du lieu danh gia.
    if (!loadDatasetFromFile("tests/custom_cases/interleaved.txt", procs, qFile, err)) {
        cout << "[FAIL] interleaved: " << err << "\n"; allPass = false;
    } else {
        cout << "\n--- Da luong tu tren tests/custom_cases/interleaved.txt ---";
        runMultiQuantum(procs, qSweep);
    }

    cout << "\n=> KET LUAN KIEM THU: " << (allPass ? "TAT CA DEU DAT (100% PASS)!" : "CO LOI CAN KIEM TRA!") << "\n";
    return allPass ? 0 : 1;
}

// ============================================================================
// PHAN 8: HAM MAIN - MENU TUONG TAC VA CHAY NHANH
// ============================================================================

void printRules() {
    cout << "================================================================================\n";
    cout << "MO PHONG DIEU PHOI TIEN TRINH CPU (FCFS | ROUND ROBIN | CAI TIEN RR-HRRN)\n";
    cout << "================================================================================\n";
    cout << "Quy uoc:\n";
    cout << "  1. Cung thoi diem den (Arrival bang nhau): giu nguyen thu tu trong tep.\n";
    cout << "  2. Round Robin: tien trinh moi den (arrival <= t) vao hang doi TRUOC khi\n";
    cout << "     tien trinh vua het luot quay lai cuoi hang doi.\n";
    cout << "  3. CPU roi [IDLE] khi chua co tien trinh nao san sang.\n";
    cout << "================================================================================\n";
}

// luu danh sach hien tai theo dung dinh dang loadDatasetFromFile()
bool saveDatasetToFile(const string& path, const vector<Process>& processes,
                       long long quantum, string& error) {
    if (!validSimulationInput(processes, quantum, error)) return false;
    ofstream fout(path.c_str());
    if (!fout.is_open()) {
        error = "Khong mo duoc tep de ghi: " + path;
        return false;
    }
    fout << processes.size() << " " << quantum << "\n";
    for (const Process& p : processes) {
        fout << p.pid << " " << p.arrival << " " << p.burst << "\n";
    }
    fout.close();
    if (!fout) {
        error = "Loi khi ghi tep: " + path;
        return false;
    }
    return true;
}

// goi tu menu 2 de nhap ten tep va xac nhan ghi de
void saveCurrentDataset(const vector<Process>& processes, long long quantum){
    if (processes.empty() || quantum <= 0){
        cout << "[CANH BAO] Hay doc tep hoac nhap du lieu truoc\n";
        return;
    }
    cout << "Nhap ten hoac duong dan tep .txt: ";
    string path;
    if (!getline(cin, path)) return;
    path = trimLine(path);
    if (path.empty()) return;
    if (path.size() < 4 || path.substr(path.size() - 4) != ".txt") path += ".txt";

    ifstream existing(path.c_str());
    if (existing.is_open()){
        existing.close();
        cout << "Tep da ton tai. Ghi de? (y/n): ";
        string answer;
        if (!getline(cin, answer)) return;
        answer = trimLine(answer);
        if (answer != "y" && answer != "Y"){
            cout << "Da huy luu tep\n";
            return;
        }
    }
    string error;
    if (saveDatasetToFile(path, processes, quantum, error)) cout << "Da luu du lieu vao: " << path << endl;
    else cout << "[LOI]" << error << endl;
}

int main(int argc, char* argv[]) {
    // --full co the dung truoc --file hoac --test.
    if (argc >= 2 && string(argv[1]) == "--full") {
        showFullOutput = true;
        for (int i = 1; i < argc; ++i) argv[i] = argv[i + 1];
        --argc;
    }
    // Ho tro chay nhanh kiem thu tu dong bang lenh: main.exe --test
    if (argc >= 2 && string(argv[1]) == "--test") {
        printRules();
        return runAllTests();
    }

    // Ho tro chay nhanh 1 tep cu the bang lenh: main.exe --file 01_CPU/sample.txt
    if (argc >= 3 && string(argv[1]) == "--file") {
        vector<Process> procs;
        long long q = 0;
        string err;
        if (!loadDatasetFromFile(argv[2], procs, q, err)) {
            cout << "[LOI DU LIEU] " << err << "\n";
            return 1;
        }
        printRules();
        ScheduleResult fcfs = runFCFS(procs);
        ScheduleResult rr = runRoundRobin(procs, q);
        ScheduleResult imp = runRRHRRN(procs, q);
        printGanttChart(fcfs); printProcessTable(fcfs);
        printGanttChart(rr);   printProcessTable(rr);
        printGanttChart(imp);  printProcessTable(imp);
        vector<ScheduleResult> all3 = {fcfs, rr, imp};
        printComparisonTable("SO SANH 3 THUAT TOAN TREN " + string(argv[2]), all3);
        printFcfsVsRrDiff(fcfs, rr);
        return 0;
    }

    // Che do Menu tuong tac mac dinh
    vector<Process> processes;
    long long quantum = 0;
    string currentSource = "(chua tai)";

    // Tu dong tai 01_CPU/sample.txt neu co san de tien quan sat ngay
    string initErr;
    if (loadDatasetFromFile("01_CPU/sample.txt", processes, quantum, initErr)) {
        currentSource = "01_CPU/sample.txt";
    }

    printRules();

    while (true) {
        cout << "\n========================= MENU CHUONG TRINH =========================\n";
        cout << "Du lieu dang mo: " << currentSource
             << " | n = " << processes.size()
             << " | q = " << quantum << "\n";
        cout << "  1. Doc du lieu tu tep (vi du: 01_CPU/sample.txt, cpu10.txt)\n";
        cout << "  2. Nhap danh sach tien trinh moi tu ban phim\n";
        cout << "  3. Thay doi luong tu thoi gian q\n";
        cout << "  4. Chay & so sanh 3 thuat toan (Gantt + Bang + Phan tich FCFS->RR)\n";
        cout << "  5. Thu nhieu luong tu q tren cung bo du lieu\n";
        cout << "  6. Chay kiem thu toan bo 01_CPU & bo tu tao (doi chieu expected.csv)\n";
        cout << "  7. Bat/tat hien thi day du Gantt va bang\n"; // THEM
        cout << "  0. Thoat\n";
        cout << "Chon chuc nang (0-7): ";

        string choiceStr;
        if (!getline(cin, choiceStr)) break;
        long long choice = -1;
        if (!parseInteger(trimLine(choiceStr), choice)) {
            cout << "[LOI] Vui long nhap so tu 0 den 7.\n";
            continue;
        }

        if (choice == 0) {
            cout << "Da thoat khoi chuong trinh!\n";
            break;
        } else if (choice == 1) {
            cout << "Nhap duong dan tep (de trong de mo 01_CPU/sample.txt): ";
            string path;
            if (!getline(cin, path)) break;
            path = trimLine(path);
            if (path.empty()) path = "01_CPU/sample.txt";
            else path = "01_CPU/" + path;

            vector<Process> temp;
            long long newQ = 0;
            string err;
            if (loadDatasetFromFile(path, temp, newQ, err)) {
                processes = temp;
                quantum = newQ;
                currentSource = path;
                cout << "Da tai thanh cong '" << path << "' (n=" << processes.size()
                     << ", q=" << quantum << ").\n";
            } else {
                cout << "[LOI DU LIEU] " << err << "\n";
            }
        } else if (choice == 2) {
            if (inputDatasetFromKeyboard(processes, quantum)) {
                currentSource = "<nhap tu ban phim>";
                // hoi luu sau khi nhap thanh cong
                cout << "Ban co muon luu du lieu ra tep .txt? (y/n): ";
                string answer;
                if (!getline(cin, answer)) break;
                answer = trimLine(answer);
                if (answer == "y" || answer == "Y") {
                    saveCurrentDataset(processes, quantum);
                }
            }
        } else if (choice == 3) {
            if (processes.empty()) {
                cout << "[CANH BAO] Hay doc tep hoac nhap du lieu truoc.\n";
                continue;
            }
            cout << "Nhap gia tri q moi (> 0): ";
            string qStr;
            if (!getline(cin, qStr)) break;
            long long newQ = 0;
            if (parseInteger(trimLine(qStr), newQ) && newQ > 0) {
                quantum = newQ;
                cout << "Da doi luong tu q = " << quantum << ".\n";
            } else {
                cout << "[LOI] q phai la so nguyen duong.\n";
            }
        } else if (choice == 4) {
            if (processes.empty()) {
                cout << "[CANH BAO] Hay doc tep hoac nhap du lieu truoc.\n";
                continue;
            }
            ScheduleResult fcfs = runFCFS(processes);
            ScheduleResult rr = runRoundRobin(processes, quantum);
            ScheduleResult imp = runRRHRRN(processes, quantum);

            printGanttChart(fcfs); printProcessTable(fcfs);
            printGanttChart(rr);   printProcessTable(rr);
            printGanttChart(imp);  printProcessTable(imp);

            vector<ScheduleResult> all3 = {fcfs, rr, imp};
            printComparisonTable("SO SANH 3 THUAT TOAN (q = " + to_string(quantum) + ")", all3);
            printFcfsVsRrDiff(fcfs, rr);
        } else if (choice == 5) {
            if (processes.empty()) {
                cout << "[CANH BAO] Hay doc tep hoac nhap du lieu truoc.\n";
                continue;
            }
            cout << "Nhap cac gia tri q cach nhau bang dau cach (vi du: 2 4 8): ";
            string line;
            if (!getline(cin, line)) break;
            vector<string> words = splitWords(trimLine(line));
            vector<long long> qList;
            bool ok = !words.empty();
            for (int i = 0; i < (int)words.size(); i++) {
                long long qVal = 0;
                if (!parseInteger(words[i], qVal) || qVal <= 0) {
                    ok = false;
                    break;
                }
                qList.push_back(qVal);
            }
            if (!ok) {
                cout << "[LOI] Danh sach q khong hop le (tat ca phai la so nguyen > 0).\n";
            } else {
                runMultiQuantum(processes, qList);
            }
        } else if (choice == 7) {
            // doi che do hien thi.
            showFullOutput = !showFullOutput;
            cout << "Hien thi day du: " << (showFullOutput ? "BAT" : "TAT") << "\n";
        } else if (choice == 6) {
            runAllTests();
        } else {
            cout << "[LOI] Lua chon khong hop le (0-7).\n";
        }
    }

    return 0;
}
